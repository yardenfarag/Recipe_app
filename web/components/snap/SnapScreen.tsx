"use client";

import { ArrowRight, ImageUp, NotebookPen, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { normalizeSocialUrl } from "@shared/lib/platformUrls";
import { fetchRecipeByUrl } from "@shared/lib/supabase/recipes";
import type { Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { PhoneHandoffDialog } from "@/components/pantry/PhoneHandoffDialog";
import { InventOfferDialog } from "@/components/snap/InventOfferDialog";
import { PhotoDropZone } from "@/components/snap/PhotoDropZone";
import { SnapBannerView } from "@/components/snap/SnapBannerView";
import { SnapIntentSwitch } from "@/components/snap/SnapIntentSwitch";
import { SnapProgress } from "@/components/snap/SnapProgress";
import { CreditsCard, WhatsAppImportCard, WriteRecipeCard } from "@/components/snap/SnapSidebar";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { AskPanel } from "@/components/ask/AskPanel";
import { useAskVisible } from "@/lib/ask/useAsk";
import { TextField } from "@/components/ui/TextField";
import { Tile, TileLabel } from "@/components/ui/Tile";
import { compressImageFile } from "@/lib/compressImage";
import { useCreditBalance } from "@/lib/credits/balance";
import { handToPantryScan } from "@/lib/pantry/scanHandoff";
import { isPdfFile, readPdfFile } from "@/lib/readPdfFile";
import { getSnapDraft } from "@/lib/snap/draft";
import { onSnapHandoff, takeSnapHandoff, type SnapHandoff } from "@/lib/snap/handoff";
import { useSnap, type SnapIntent } from "@/lib/snap/useSnap";
import { forgetWaitingLink, readWaitingLink, rememberWaitingLink } from "@/lib/snap/waitingLink";

/** True while typing somewhere, so a paste there is left alone. */
function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)));
}

/** A dragged link: from another tab's address bar or a link on a page. */
function droppedUrl(data: DataTransfer): string | null {
  const uriList = data.getData("text/uri-list").split(/\r?\n/).find((line) => line && !line.startsWith("#"));
  return normalizeSocialUrl(uriList ?? data.getData("text/plain") ?? "");
}

const dragHasContent = (data: DataTransfer | null) =>
  Boolean(data && (data.types.includes("Files") || data.types.includes("text/uri-list") || data.types.includes("text/plain")));

/**
 * Snap: paste a link or bring a photo, and get the recipe (or, in Guess the recipe, a best guess for a dish). On the
 * web a link or photo can be pasted anywhere on the page, and a photo or link dropped onto it. While Pinch works the
 * form gives way to the progress; then the recipe is saved for them and opens (or, if that save fails, opens in the
 * preview at /recipe/preview to save).
 */
export function SnapScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { quota, refresh } = useCreditBalance();
  const snap = useSnap({ onSettled: () => void refresh() });
  const { job, finished, progress, banner, setBanner, run } = snap;
  const [intent, setIntent] = useState<SnapIntent>("extract");
  /** Snap's third mode, Ask Pinch (PIN-65): its own panel instead of the link and the photo. */
  const [asking, setAsking] = useState(false);
  /** An ask to pick up again: Pinch had a question when its page was already closed. */
  const [askAgain, setAskAgain] = useState<{ ask: string } | null>(null);
  const askVisible = useAskVisible();
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ url: string; intent: SnapIntent; recipe: Recipe } | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const { language } = useLanguage();
  /** Wraps the link field, to focus its input. */
  const urlField = useRef<HTMLDivElement>(null);
  const focusUrl = useCallback(() => urlField.current?.querySelector("input")?.focus(), []);
  /** Wraps the photo drop zone, to open its picker from a failed link's "Use a screenshot". */
  const photoZone = useRef<HTMLDivElement>(null);
  const busy = job != null;
  const invent = intent === "invent";

  useEffect(() => {
    // An import that is waiting to be saved lives in this browser's storage, so it is read after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraftTitle(getSnapDraft()?.recipe.title?.trim() || null);
  }, []);

  // Already in the library? Looked up as you type, so it can be opened instead of imported again.
  const target = normalizeSocialUrl(url);
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchRecipeByUrl(target, intent === "invent" ? "invented" : "extracted")
        .then((recipe) => {
          if (!cancelled) setExisting(recipe ? { url: target, intent, recipe } : null);
        })
        .catch(() => {
          // The import itself still finds a saved recipe, without charging.
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [target, intent]);
  const saved = existing && existing.url === target && existing.intent === intent ? existing.recipe : null;

  /** A photo, or in Snap a PDF too (PIN-72). Guess the recipe takes photos only. */
  const importFile = useCallback(
    async (file: File) => {
      if (busy) return;
      if (!invent && isPdfFile(file)) {
        const pdf = await readPdfFile(file);
        if (!pdf.ok) {
          setBanner({ tone: "error", message: t(pdf.reason === "too_large" ? "snap.pdfTooLarge" : "snap.pdfUnreadable") });
          return;
        }
        await run({ intent: "extract", source: { type: "pdf", base64: pdf.base64, name: file.name } });
        return;
      }
      if (!file.type.startsWith("image/")) {
        setBanner({ tone: "error", message: t(invent ? "web.snap.notAnImage" : "web.snap.notAPhotoOrPdf") });
        return;
      }
      const image = await compressImageFile(file);
      if (!image) {
        setBanner({ tone: "error", message: t("snap.photoTooLarge") });
        return;
      }
      await run({ intent, source: { type: "photo", base64: image.base64, mimeType: image.mimeType, original: file } });
    },
    [busy, intent, invent, run, setBanner, t],
  );

  /**
   * A link that arrived without the form (pasted onto the page, or handed over by the Snap bar): show it in the
   * field and start at once. Already saved? Open it instead of importing (and charging) again.
   */
  const startLink = useCallback(
    (link: string, as: SnapIntent) => {
      setUrl(link);
      setUrlError(null);
      setBanner(null);
      void fetchRecipeByUrl(link, as === "invent" ? "invented" : "extracted")
        .catch(() => null)
        .then((recipe) => {
          if (recipe) router.push(`/recipe/${recipe.id}`);
          else void run({ intent: as, source: { type: "url", url: link } });
        });
    },
    [router, run, setBanner],
  );

  /** Starts on what was handed over, as if entered here. */
  const takeHandoff = useCallback(
    (handoff: SnapHandoff) => {
      if ("ask" in handoff) {
        setAskAgain(handoff);
        setAsking(true);
        return;
      }
      setAsking(false);
      if ("file" in handoff) void importFile(handoff.file);
      else startLink(handoff.url, "extract");
    },
    [importFile, startLink],
  );

  // A link from Ask Pinch on this very page.
  useEffect(
    () =>
      onSnapHandoff(() => {
        const handoff = takeSnapHandoff();
        if (handoff) takeHandoff(handoff);
      }),
    [takeHandoff],
  );

  // Sent here by the Snap bar (⌘K, or the one on the Library) or by Ask Pinch.
  const handoffTaken = useRef(false);
  useEffect(() => {
    if (handoffTaken.current) return;
    handoffTaken.current = true;
    const handoff = takeSnapHandoff();
    if (!handoff) {
      // Back from buying credits: the link they wanted is in the field again, for them to start.
      const waiting = userId ? readWaitingLink(userId) : null;
      if (waiting) {
        // sessionStorage can only be read after the first render; this runs once.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setUrl(waiting.url);
        setIntent(waiting.intent);
      }
      return;
    }
    // Starting what was handed over is the point of this effect; it runs once.
    takeHandoff(handoff);
  }, [takeHandoff, userId]);

  // With no credits the link is kept through the checkout (waitingLink.ts). With credits again, the field has it.
  const credits = quota?.totalCredits;
  const outOfCredits = banner?.tone === "credits" || (credits != null && credits <= 0);
  useEffect(() => {
    if (outOfCredits && target && userId) rememberWaitingLink(userId, { url: target, intent });
    else if (credits != null) forgetWaitingLink();
  }, [credits, intent, outOfCredits, target, userId]);

  /** A dropped link waits in the field, since a drag can land by mistake. */
  const takeLink = useCallback((link: string) => {
    setUrl(link);
    setUrlError(null);
    // After the field has the link, so the caret lands at its end.
    requestAnimationFrame(focusUrl);
  }, [focusUrl]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!target) {
      setUrlError(t("snap.invalidUrl"));
      focusUrl();
      return;
    }
    if (saved) {
      router.push(`/recipe/${saved.id}`);
      return;
    }
    setUrl(target);
    void run({ intent, source: { type: "url", url: target } });
  }

  // Paste anywhere: a photo imports it, and so does a link pasted outside a field (the tip on this page says so).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (busy || document.querySelector("[role=dialog], [role=menu]")) return;
      const data = event.clipboardData;
      if (!data) return;
      const photo = Array.from(data.files).find((file) => file.type.startsWith("image/"));
      if (photo) {
        event.preventDefault();
        void importFile(photo);
        return;
      }
      if (isTypingTarget(event.target)) return;
      const link = normalizeSocialUrl(data.getData("text/plain"));
      if (link) {
        event.preventDefault();
        startLink(link, intent);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy, importFile, intent, startLink]);

  // Drop anywhere: a photo (or, in Snap, a PDF) imports it, a link fills the field.
  useEffect(() => {
    let depth = 0;
    const onEnter = (event: DragEvent) => {
      if (busy || !dragHasContent(event.dataTransfer)) return;
      depth += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (busy || !dragHasContent(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (busy || !event.dataTransfer) return;
      event.preventDefault();
      const file = event.dataTransfer.files[0];
      if (file) {
        void importFile(file);
        return;
      }
      const link = droppedUrl(event.dataTransfer);
      if (link) takeLink(link);
      else setBanner({ tone: "error", message: t("snap.invalidUrl") });
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [busy, importFile, setBanner, t, takeLink]);

  return (
    <>
      <PageHeader
        title={asking ? t("ask.mode") : invent ? t("snap.inventTitle") : t("snap.title")}
        subtitle={asking ? t("ask.subtitle") : invent ? t("snap.inventSubtitle") : t("snap.subtitle")}
        tabTitle={t("tabs.snap")}
      />

      {draftTitle && !busy ? (
        <Tile role="status" size="md" className="mb-4 flex flex-wrap items-center gap-3 p-4">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-text">
            <NotebookPen className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 basis-40 text-[15px] font-semibold text-text">{t("web.snap.draftWaiting", { title: draftTitle })}</span>
          <Link href="/recipe/preview" data-track="snap.draft.preview" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {t("recipe.preview")}
          </Link>
        </Tile>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {job ? (
            <SnapProgress job={job} finished={finished} progress={progress} />
          ) : (
            <>
              <div>
                <SnapIntentSwitch
                  value={asking && askVisible ? "ask" : intent}
                  withAsk={askVisible}
                  onChange={(next) => {
                    setAsking(next === "ask");
                    if (next !== "ask") setIntent(next);
                    setBanner(null);
                  }}
                />
                {invent && !asking ? <p className="mt-3 max-w-2xl px-1 text-sm leading-relaxed text-muted">{t("snap.inventDisclaimer")}</p> : null}
              </div>

              {asking && askVisible ? (
                <AskPanel key={askAgain?.ask} startWith={askAgain?.ask} />
              ) : (
                <>
              {/* The link and its button. */}
              <Tile as="section" className="p-5 md:p-6">
                <form onSubmit={submit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div ref={urlField} className="min-w-0 flex-1">
                    <TextField
                      label={invent ? t("snap.inventUrlLabel") : t("snap.urlLabel")}
                      placeholder={invent ? t("snap.inventUrlPlaceholder") : t("snap.urlPlaceholder")}
                      value={url}
                      onChange={(event) => {
                        setUrl(event.target.value);
                        setUrlError(null);
                        if (banner) setBanner(null);
                      }}
                      error={urlError ?? undefined}
                      type="url"
                      inputMode="url"
                      dir="ltr"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="go"
                      className="h-14"
                    />
                  </div>
                  {/* 26 px: the field's label and the gap under it, so the button lines up with the field. */}
                  <Button type="submit" size="lg" trackId={`snap.submit.${intent}`} disabled={!url.trim()} className="sm:mt-[26px]">
                    {invent ? t("snap.modeInvent") : t("tabs.snap")}
                    <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
                  </Button>
                </form>

                {saved ? (
                  <div role="status" className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-success-soft py-2.5 ps-4 pe-2.5 text-sm">
                    <span className="min-w-0 flex-1 font-medium text-success">{t("recipe.alreadySaved")}</span>
                    <Link href={`/recipe/${saved.id}`} data-track="snap.already_saved.open" className={buttonClasses({ variant: "outline", size: "sm" })}>
                      {t("hub.openInLibrary")}
                    </Link>
                  </div>
                ) : null}

                {banner ? (
                  <div className="mt-3">
                    <SnapBannerView
                      banner={banner}
                      onDismiss={() => setBanner(null)}
                      onScanKitchen={({ place, photo }) => {
                        handToPantryScan(photo);
                        router.push(`/pantry/scan?place=${place}`);
                      }}
                      failedLink={{
                        onRetry: (link) => void run({ intent: "extract", source: { type: "url", url: link } }),
                        // Opens the photo picker: a screenshot of the caption or comments often has the recipe.
                        onScreenshot: () => photoZone.current?.querySelector<HTMLButtonElement>("button")?.click(),
                        onGuess: (link) => {
                          setIntent("invent");
                          void run({ intent: "invent", source: { type: "url", url: link } });
                        },
                      }}
                    />
                  </div>
                ) : null}
              </Tile>

              <TileLabel as="div" className="flex items-center gap-3 px-2">
                <span aria-hidden className="h-px flex-1 bg-border" />
                {t("web.snap.or")}
                <span aria-hidden className="h-px flex-1 bg-border" />
              </TileLabel>

              {/* The photo (or PDF). Wrapped so a failed link's "Use a screenshot" can open its picker. */}
              <Tile className="p-3 md:p-4">
                <div ref={photoZone}>
                  <PhotoDropZone intent={intent} onFile={(file) => void importFile(file)} />
                </div>
                {/* On a computer: take the photo with the phone instead (PIN-181). A phone's picker already offers its camera. */}
                <div className="mt-3 flex justify-center pointer-coarse:hidden">
                  <Button variant="ghost" size="sm" trackId="snap.use_phone" disabled={busy} onClick={() => setPhoneOpen(true)}>
                    <Smartphone aria-hidden className="h-4 w-4" />
                    {t("pantry.scan.usePhone")}
                  </Button>
                </div>
              </Tile>
                </>
              )}
            </>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <CreditsCard quota={quota} />
          <WriteRecipeCard />
          <WhatsAppImportCard />
        </aside>
      </div>

      <InventOfferDialog offer={snap.offer} onAccept={snap.acceptOffer} onExtractAnyway={snap.extractAnyway} onClose={snap.dismissOffer} />

      <PhoneHandoffDialog
        open={phoneOpen}
        onOpenChange={setPhoneOpen}
        purpose={invent ? "guess" : "snap"}
        language={language}
        onPhoto={(photo) => void run({ intent, source: { type: "photo", base64: photo.base64, mimeType: photo.mimeType } })}
      />

      {dragging ? (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-overlay p-6 backdrop-blur-[2px] animate-fade-in">
          <div className="flex flex-col items-center gap-3 rounded-tile border-2 border-dashed border-primary bg-surface px-10 py-8 text-center shadow-lift">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft text-primary-text">
              <ImageUp className="h-7 w-7" />
            </span>
            <p className="font-display text-xl font-bold text-text">{t(invent ? "web.snap.dropTitle" : "web.snap.dropTitlePdf")}</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
