"use client";

import { ChevronDown, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SettingsList, SettingsRail } from "@/components/settings/SettingsMenu";
import { SettingsProfileProvider } from "@/components/settings/SettingsProfile";
import { buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { cn } from "@/lib/cn";
import { settingsSectionFor } from "@/lib/settings/sections";
import { useWideLayout } from "@/lib/settings/useWideLayout";

/**
 * Every settings page sits in this. On a desktop the menu is on the start side and the open page beside it;
 * `/settings` opens Account there. On a phone or tablet `/settings` is the menu, and each page is a screen of its
 * own with a way back. Changing the language flips the sides but keeps you on the same page.
 */
export function SettingsFrame({ children }: { children: ReactNode }) {
  return (
    <SettingsProfileProvider>
      <Frame>{children}</Frame>
    </SettingsProfileProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const wide = useWideLayout();
  const section = settingsSectionFor(usePathname());

  if (wide) {
    return (
      <div className="grid grid-cols-[16rem_minmax(0,1fr)] gap-8 xl:grid-cols-[18rem_minmax(0,1fr)] xl:gap-12">
        <MenuColumn>
          <SettingsRail current={section?.id ?? "account"} />
        </MenuColumn>
        {/* A container, so the page lays itself out by its own width, not the window's. */}
        <div className="@container min-w-0">{children}</div>
      </div>
    );
  }

  if (!section) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <PageHeader title={t("settings.title")} subtitle={t("settings.subtitle")} />
        <SettingsList />
      </div>
    );
  }

  return (
    <div className="@container mx-auto w-full max-w-2xl">
      <Link
        href="/settings"
        data-track="settings.back"
        className={buttonClasses({ variant: "ghost", size: "sm", className: "-ms-2 mb-3 gap-1 ps-1.5 pe-3 text-primary-text pointer-coarse:h-11" })}
      >
        <ChevronLeft aria-hidden className="h-5 w-5 rtl:rotate-180" />
        {t("settings.title")}
      </Link>
      {children}
    </div>
  );
}

/**
 * The menu's column. It stays in view while the page scrolls. In a window too short for it, it scrolls on its own,
 * without a scrollbar: a fade with an arrow at the bottom says there is more, until the end is reached.
 */
function MenuColumn({ children }: { children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!end.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setMore(!entry.isIntersecting), { root: scroller.current });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, []);

  return (
    <aside className="sticky top-7 -mx-1 flex max-h-[calc(100dvh-3.5rem)] flex-col self-start">
      {/* The small padding keeps a row's focus outline from being cut off. */}
      <div ref={scroller} className="scroll-col overscroll-contain px-1 pb-4">
        {children}
        <div ref={end} aria-hidden className="h-px" />
      </div>
      <div
        aria-hidden
        data-testid="settings-menu-more"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 flex h-20 items-end justify-center bg-linear-to-b from-bg/0 to-bg to-70% transition-opacity",
          !more && "opacity-0",
        )}
      >
        <ChevronDown className="h-5 w-5 text-muted" />
      </div>
    </aside>
  );
}
