"use client";

import { useTranslations } from "next-intl";

import { EmptyState, LoadingState } from "@/components/ds/states";
import { Button } from "@/components/ui/button";

/** Loading state of a calendar surface (the shell is already drawn; the rows fill in). */
export function CalendarLoading({ className }: { className?: string }) {
  const t = useTranslations("appointments.calendar");
  return (
    <LoadingState
      title={t("loading")}
      description={t("loadingText")}
      className={className}
    />
  );
}

/** Error state of a calendar surface, with Try again. */
export function CalendarError({
  onRetry,
  className,
}: {
  onRetry: () => void;
  className?: string;
}) {
  const t = useTranslations("appointments.calendar");
  const tc = useTranslations("common.actions");
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="danger"
        title={t("loadError")}
        description={t("loadErrorText")}
        actions={<Button onClick={onRetry}>{tc("tryAgain")}</Button>}
        className={className ?? "py-16"}
      />
    </div>
  );
}
