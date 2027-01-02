import { Check } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/**
 * The kit's tick box, one look everywhere (PIN-256): a rounded square, filled with the brand colour once ticked, as on
 * the phone (src/components/ui/CheckSquare.tsx). Drawn only, for a row that is itself the checkbox; inside a `group`
 * its edge takes the brand colour while the mouse is over the row.
 */
export function CheckMark({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-colors",
        checked ? "border-primary bg-primary text-on-primary" : "border-muted/60 group-hover:border-primary",
        className,
      )}
    >
      {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : null}
    </span>
  );
}

/** A real checkbox (for a form or a `<label>`) with that look. Put it in a `<label>` for a bigger target. */
export function Checkbox({ checked, trackId, className, ...props }: Omit<ComponentProps<"input">, "type" | "checked"> & { checked: boolean; trackId?: string }) {
  return (
    <span className={cn("group relative inline-grid shrink-0", className)}>
      {/* The browser's own box lies unseen over the drawn one: it takes the clicks, the keys and the focus ring. */}
      <input
        type="checkbox"
        checked={checked}
        data-track={trackId}
        className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        {...props}
      />
      <CheckMark checked={checked} className="pointer-events-none" />
    </span>
  );
}
