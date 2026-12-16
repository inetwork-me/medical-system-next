import * as React from "react"

import { cn } from "@/lib/utils"
import { GROUP_ROW, primaryFirst } from "@/lib/button-order"

/**
 * Button group (v13.1). Use it for any row of 2+ buttons where one is primary (filled) or red; never a bare
 * `flex gap-2` div. PageHeader `actions`, DialogFooter and the mobile action bar already order their buttons.
 *
 * List the children in the long-standing visual English order, **primary LAST** ([⋯, secondary, primary]).
 * The group renders them primary-first (`primaryFirst`, also the Tab and screen-reader order) and lays them out
 * row-reverse in LTR and row in RTL, so the primary is the rightmost button in English and in Arabic. A spacer
 * (`<span className="flex-1" />`) inside the group pushes the items before it to the far left in both languages.
 *
 * - `stack` ("sm" | "md"): below that breakpoint the buttons stack, primary on top.
 * - `end`: the buttons pack to the end side of a full-width row (right in English, left in Arabic).
 */
export function ButtonGroup({
  stack,
  end,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { stack?: "sm" | "md"; end?: boolean }) {
  const row = !stack
    ? cn(GROUP_ROW, end && "ltr:justify-start rtl:justify-end")
    : stack === "sm"
      ? cn("flex flex-col sm:ltr:flex-row-reverse sm:rtl:flex-row", end && "sm:ltr:justify-start sm:rtl:justify-end")
      : cn("flex flex-col md:ltr:flex-row-reverse md:rtl:flex-row", end && "md:ltr:justify-start md:rtl:justify-end")
  return (
    <div data-slot="button-group" className={cn("gap-2", row, !stack && "items-center", className)} {...props}>
      {primaryFirst(children)}
    </div>
  )
}
