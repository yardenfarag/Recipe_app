"use client";

import { Link2Off } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/components/AuthProvider";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";

/** A link to a shared collection, or to a recipe in it, that doesn't work any more. */
export function LinkGone({ trackId }: { trackId: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <EmptyState
      icon={<Link2Off aria-hidden />}
      title={t("recipe.shareNotFound")}
      body={t("sharedCollection.goneBody")}
      action={
        // A guest has no Library; signing up is in the bar above.
        user ? (
          <Link href="/" data-track={trackId} className={buttonClasses({ variant: "primary" })}>
            {t("recipe.goToLibrary")}
          </Link>
        ) : null
      }
    />
  );
}
