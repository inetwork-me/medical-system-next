"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useAuthMode } from "@/components/shell/session"
import { stamp } from "@/lib/export/files"
import { toast } from "@/components/ds/toast"

import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { ClinicPage, useCurrentClinic } from "./clinic/frame"
import { ClinicsFrame } from "./frame"
import { PriceList, useExportPrices } from "./prices"
import { usePriceExport } from "./prices-source"

/** Clinics · Services & prices (module tab): the price list for all clinics; action Export price list. */
export function AllPricesPage() {
  const t = useTranslations("clinics.prices")
  const exportPrices = useExportPrices()
  // On the real session the file is the API's, for the page's current clinic and search, and needs the export permission.
  const [filters, setFilters] = React.useState({ only: "all", query: "" })
  const api = usePriceExport(useAuthMode() === "api", filters.only, filters.query)
  const exportList = async () => {
    if (!api.live) return exportPrices()
    const file = `price-list-${stamp()}.xlsx`
    if (await api.exportXlsx()) toast.success(t("exported"), { description: t("exportedText", { file }) })
    else toast.error(t("exportFailed"), { description: t("loadFailedText"), retry: () => void exportList() })
  }
  return (
    <ClinicsFrame
      actions={
        !api.live || api.canExport ? (
          <Button variant="outline" onClick={() => void exportList()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        ) : undefined
      }
    >
      <PriceList onFilters={setFilters} />
    </ClinicsFrame>
  )
}

/** Clinic page · Services & prices: this clinic's price table. */
export function ClinicPricesPage() {
  const c = useCurrentClinic()
  return (
    <ClinicPage>
      <PriceList clinic={c} />
    </ClinicPage>
  )
}
