"use client";

import { ArrowLeft, ChevronRight, Copy, Download, EyeOff, ImageIcon, Link2, Send } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { courseName, eventDateText } from "@shared/lib/events/eventView";
import type { MenuView } from "@shared/lib/events/menu";
import { toPlanDate } from "@shared/lib/mealPlan/week";
import { menuPictureSpec, pictureFileName } from "@shared/lib/picture/menuSpec";
import { eventMenuUrl } from "@shared/lib/supabase/events";
import { showToast } from "@shared/lib/toast";
import type { CookEvent } from "@shared/types/event";

import { EventSkeleton } from "@/components/events/EventPage";
import { EventMissing } from "@/components/events/EventSetupPages";
import { useLanguage } from "@/components/LanguageProvider";
import { SwitchRow } from "@/components/settings/controls";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { Tile } from "@/components/ui/Tile";
import { captureEventShared } from "@/lib/analytics";
import { useEvent } from "@/lib/events/useEvents";
import { pageFonts, usePictureOfMenu } from "@/lib/events/usePictureOfMenu";

type How = "picture" | "link";

const never = () => () => undefined;
/** A browser that can hand a picture to another app (a phone's). */
const canSendFiles = () => {
  try {
    return window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "menu.png", { type: "image/png" })] });
  } catch {
    return false;
  }
};

/**
 * The menu for the guests (PIN-223): a picture, which is all most of them need, or a link to a page with the dishes
 * and, if the host wants, the whole recipes. Neither shows who the guests are or what they can't eat.
 */
export function EventSharePage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const state = useEvent(id);
  const { event, loading, failed, retry, view, reading } = state;
  const [how, setHow] = useState<How>("picture");

  if (failed) {
    return (
      <>
        <PageHeader title={t("events.share.title")} />
        <ErrorState title={t("events.loadFailed")} trackId="events.load_error" onRetry={retry} />
      </>
    );
  }
  if (loading) return <EventSkeleton />;
  if (!event) return <EventMissing />;

  return (
    <>
      <Link href={`/events/${id}`} data-track="events.share.back" className={buttonClasses({ variant: "ghost", size: "sm", className: "-ms-3 mb-2 w-fit" })}>
        <ArrowLeft aria-hidden className="h-[18px] w-[18px] rtl:rotate-180" />
        <bdi>{event.name}</bdi>
      </Link>
      <PageHeader title={t("events.share.title")} />
      <SegmentedControl<How>
        label={t("events.share.title")}
        kind="tabs"
        value={how}
        onChange={setHow}
        className="mb-5 w-full max-w-xs self-start"
        fullWidth
        options={[
          { value: "picture", label: t("events.share.picture"), icon: <ImageIcon aria-hidden className="h-4 w-4" />, trackId: "events.share.as_picture", controls: "share-panel" },
          { value: "link", label: t("events.share.link"), icon: <Link2 aria-hidden className="h-4 w-4" />, trackId: "events.share.as_link", controls: "share-panel" },
        ]}
      />
      <div id="share-panel" role="tabpanel" aria-label={t(how === "picture" ? "events.share.picture" : "events.share.link")} className="grid items-start gap-5 md:grid-cols-[minmax(0,24rem)_minmax(0,26rem)] md:gap-8">
        {how === "picture" ? (
          <AsPicture event={event} view={view} ready={!reading} language={language} />
        ) : (
          <AsLink event={event} view={view} language={language} onShare={async (full) => eventMenuUrl(await state.store!.share(id, full))} />
        )}
      </div>
    </>
  );
}

function PrivateNote() {
  const { t } = useTranslation();
  return (
    <p className="flex items-start gap-2.5 text-sm leading-relaxed text-muted">
      <EyeOff aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      {t("events.share.private")}
    </p>
  );
}

function AsPicture({ event, view, ready, language }: { event: CookEvent; view: MenuView; ready: boolean; language: string }) {
  const { t } = useTranslation();
  const spec = useMemo(
    () => (ready && typeof window !== "undefined" ? menuPictureSpec(event, view, { language, today: toPlanDate(new Date()), fonts: pageFonts(), t }) : null),
    [event, language, ready, t, view],
  );
  const { picture, failed, retry } = usePictureOfMenu(spec);
  const canSend = useSyncExternalStore(never, canSendFiles, () => false);
  const name = pictureFileName(event.name);

  function download() {
    if (!picture) return;
    const link = document.createElement("a");
    link.href = picture.url;
    link.download = name;
    link.click();
    captureEventShared({ kind: "picture" });
  }

  async function copy() {
    if (!picture) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture.blob })]);
      showToast(t("events.share.pictureCopied"));
      captureEventShared({ kind: "picture" });
    } catch {
      showToast(t("events.share.copyFailed"), "error");
    }
  }

  async function send() {
    if (!picture) return;
    try {
      await navigator.share({ files: [new File([picture.blob], name, { type: "image/png" })] });
      captureEventShared({ kind: "picture" });
    } catch {
      // Closed without sending.
    }
  }

  if (failed) return <ErrorState title={t("events.share.pictureFailed")} trackId="events.share.picture_error" onRetry={retry} className="md:col-span-2" />;
  return (
    <>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture.url} alt={t("events.share.menuOf", { name: event.name })} className="w-full rounded-tile" />
      ) : (
        <div role="status">
          <span className="sr-only">{t("events.share.making")}</span>
          <Skeleton className="aspect-[4/5] w-full rounded-tile" />
        </div>
      )}
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-relaxed text-text">{t("events.share.pictureHint")}</p>
        <div className="flex flex-col gap-2.5">
          {canSend ? (
            <Button size="lg" trackId="events.share.send" disabled={!picture} onClick={() => void send()}>
              <Send aria-hidden className="h-5 w-5 rtl:-scale-x-100" />
              {t("events.share.send")}
            </Button>
          ) : null}
          <Button size="lg" variant={canSend ? "outline" : "primary"} trackId="events.share.download" disabled={!picture} onClick={download}>
            <Download aria-hidden className="h-5 w-5" />
            {t("events.share.download")}
          </Button>
          <Button size="lg" variant="outline" trackId="events.share.copy_picture" disabled={!picture} onClick={() => void copy()}>
            <Copy aria-hidden className="h-5 w-5" />
            {t("events.share.copyPicture")}
          </Button>
        </div>
        <PrivateNote />
      </div>
    </>
  );
}

function AsLink({ event, view, language, onShare }: { event: CookEvent; view: MenuView; language: string; onShare: (full: boolean) => Promise<string> }) {
  const { t } = useTranslation();
  const [full, setFull] = useState(event.share?.includeRecipes ?? false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = event.share ? eventMenuUrl(event.share.token) : null;

  function change(next: boolean) {
    setFull(next);
    // Before the link exists there is nothing to change yet.
    if (event.share) {
      onShare(next).catch(() => {
        setFull(!next);
        showToast(t("events.share.linkFailed"), "error");
      });
    }
  }

  async function copy() {
    setBusy(true);
    setFailed(false);
    const link = onShare(full);
    const failedToShare = link.then(
      () => false,
      () => true,
    );
    try {
      // Given the promise, Safari still counts this as the tap's own copy after the link was made.
      const text = link.then((value) => new Blob([value], { type: "text/plain" }));
      if (typeof ClipboardItem === "function") await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
      else await navigator.clipboard.writeText(await link);
      showToast(t("events.share.linkCopied"));
      captureEventShared({ kind: full ? "link_full" : "link" });
    } catch {
      // The link is on screen either way, to copy by hand.
      const noLink = await failedToShare;
      setFailed(noLink);
      showToast(t(noLink ? "events.share.linkFailed" : "events.share.copyFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <GuestPreview event={event} view={view} language={language} full={full} />
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-relaxed text-text">{t("events.share.linkHint")}</p>
        <SwitchRow label={t("events.share.full")} hint={t(full ? "events.share.fullOn" : "events.share.fullOff")} checked={full} onChange={change} trackId="events.share.include_recipes" />
        {url ? (
          <p dir="ltr" className="rounded-btn border border-border bg-surface px-4 py-3 text-sm break-all text-text select-all">
            {url}
          </p>
        ) : null}
        <Button size="lg" trackId="events.share.copy_link" busy={busy} onClick={() => void copy()}>
          {busy ? null : <Copy aria-hidden className="h-5 w-5" />}
          {t("events.share.copyLink")}
        </Button>
        {failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {t("events.share.linkFailed")}
          </p>
        ) : null}
        <p className="text-sm leading-relaxed text-muted">{t("events.share.off")}</p>
        <PrivateNote />
      </div>
    </>
  );
}

/** What guests will see at the link: the dishes, each one a way into its recipe when the recipes are included. */
function GuestPreview({ event, view, language, full }: { event: CookEvent; view: MenuView; language: string; full: boolean }) {
  const { t } = useTranslation();
  return (
    <Tile className="flex flex-col gap-5 p-5 md:p-6">
      <div>
        <p className="font-display text-2xl leading-tight font-bold text-text [overflow-wrap:anywhere]">
          <bdi>{event.name}</bdi>
        </p>
        <p className="mt-1 text-[15px] text-muted">{eventDateText(event.date, language, toPlanDate(new Date()))}</p>
      </div>
      {view.courses.map(({ course, dishes }) => (
        <div key={course}>
          <p className="mb-2 text-sm font-semibold text-muted">{courseName(course, t)}</p>
          <ul className="flex flex-col gap-2.5">
            {dishes.map((dish) => (
              <li key={dish.id} className="flex items-center gap-3">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-element">
                  {dish.candidate?.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={dish.candidate.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold text-text">{dish.title}</span>
                {full && dish.candidate ? <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted rtl:rotate-180" /> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Tile>
  );
}
