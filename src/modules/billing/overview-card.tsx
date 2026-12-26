import * as React from "react"

import { cn } from "@/lib/utils"

/** Card shell shared by the Billing › Overview widgets. */
export function Card({ id, title, text, action, children, className }: { id: string; title: string; text: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={id} className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{text}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}
