"use client";

import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CRUMBS, FIRST_COOK } from "@shared/lib/firstCook";

import { CookieMark } from "@/components/CookieMark";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";

/**
 * The celebration of the account's very first cook (PIN-193), shown once. From here the cook can add a photo of the
 * dish (`photoOffer`) or leave a note.
 */
export function FirstCookDialog({
  open,
  onClose,
  onAddNote,
  photoOffer,
}: {
  open: boolean;
  onClose: () => void;
  onAddNote: () => void;
  photoOffer: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {open ? (
        <DialogContent
          title={t("recipe.firstCookTitle")}
          description={t("recipe.firstCookBody")}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="ghost" trackId="first_cook.close">
                  {t("common.close")}
                </Button>
              </DialogClose>
              <Button trackId="first_cook.add_note" onClick={onAddNote}>
                {t("recipe.cookedNoteTitle")}
              </Button>
            </>
          }
        >
          <CrumbBurst />
          <div className="mt-5">{photoOffer}</div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Plain CSS (`.cookie-pop`, `.crumb-burst` in globals.css). The crumbs stay where they land, also with reduced motion. */
function CrumbBurst() {
  return (
    <div aria-hidden data-testid="first-cook-art" className="relative mx-auto grid place-items-center" style={{ width: FIRST_COOK.stage, height: FIRST_COOK.stage }}>
      {CRUMBS.map((crumb) => (
        <span
          key={`${crumb.x},${crumb.y}`}
          className={cn("crumb-burst absolute rounded-full", crumb.tone === "accent" ? "bg-accent" : "bg-primary")}
          style={
            {
              width: crumb.size,
              height: crumb.size,
              "--crumb-x": `${crumb.x}px`,
              "--crumb-y": `${crumb.y}px`,
              "--crumb-at": `${crumb.delay}ms`,
              "--crumb-for": `${FIRST_COOK.crumb}ms`,
            } as CSSProperties
          }
        />
      ))}
      <span className="cookie-pop text-primary" style={{ "--pop-for": `${FIRST_COOK.pop}ms` } as CSSProperties}>
        <CookieMark size={FIRST_COOK.cookie} />
      </span>
    </div>
  );
}
