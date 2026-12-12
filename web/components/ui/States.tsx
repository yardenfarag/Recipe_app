"use client";

import { CloudOff } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";

/**
 * While something is under way that has no shape of its own: signing in, opening a scan. A page or list that loads
 * shows its outline instead (`components/PageSkeletons.tsx`, PIN-198).
 */
export function LoadingState({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn("flex min-h-64 flex-1 items-center justify-center p-6", className)}>
      <Spinner label={label} />
    </div>
  );
}

/** Something failed. Says so plainly and offers to try again, instead of a blank page. `second` is another way out. */
export function ErrorState({
  title,
  body,
  onRetry,
  className,
  trackId,
  second,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  second?: ReactNode;
  className?: string;
  /** Activity-log id prefix (ADR 020): the retry button logs `<trackId>.retry`. */
  trackId?: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={cn("mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center", className)}>
      <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-danger-soft text-danger">
        <CloudOff aria-hidden className="h-7 w-7" />
      </span>
      <h2 className="text-lg font-bold text-text">{title ?? t("web.errorTitle")}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{body ?? t("web.errorBody")}</p>
      {onRetry ? (
        <Button variant="secondary" className="mt-5" trackId={trackId ? `${trackId}.retry` : undefined} onClick={onRetry}>
          {t("common.tryAgainAction")}
        </Button>
      ) : null}
      {second ? <div className="mt-2">{second}</div> : null}
    </div>
  );
}

/**
 * Nothing here yet (PIN-197). One line about what the place is for, the one button that fills it (`action`, the
 * primary button), and at most one quieter way (`second`, a `ghost` button or link). Never without an action.
 */
export function EmptyState({
  icon,
  title,
  body,
  action,
  second,
  className,
}: {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
  second?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center", className)}>
      {icon ? (
        <span className="mb-5 grid h-16 w-16 place-items-center rounded-[20px] bg-primary-soft text-primary-text [&_svg]:h-8 [&_svg]:w-8">
          {icon}
        </span>
      ) : null}
      <h2 className="text-xl font-bold text-balance text-text">{title}</h2>
      {body ? <p className="mt-2 text-[15px] leading-relaxed text-pretty text-muted">{body}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
      {second ? <div className="mt-2">{second}</div> : null}
    </div>
  );
}
