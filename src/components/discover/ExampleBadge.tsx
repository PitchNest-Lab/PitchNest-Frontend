import React from "react";
import { cn } from "../../lib/utils";

/**
 * Marks an example profile: a sample that shows what a complete business page
 * looks like. Examples are listed after real businesses.
 */
export function ExampleBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="An example profile that shows what a complete PitchNest business page looks like"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-spot-200 bg-spot-50 px-2 py-0.5 text-[10px] font-bold text-spot-700 dark:border-spot-500/30 dark:bg-spot-500/10 dark:text-spot-300",
        className,
      )}
    >
      Example
    </span>
  );
}
