"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { StockFrame, stockCan } from "./frame"
import { OrdersCardLive, useOrders } from "./orders-card-live"

/** The New purchase order dialog, loaded when it is opened. */
const OrderDialogLive = dynamic(() => import("./order-dialog-live").then((m) => m.OrderDialogLive), { ssr: false })

/** Stock > Purchasing on the API: open orders first, then the newest, 20 a page. Open goes to the page of the order. */
export function PurchasingTabLive() {
  const ta = useTranslations("stock.actions")
  const list = useOrders()
  const [creating, setCreating] = React.useState(false)

  return (
    <StockFrame
      openOrders={list.meta?.open ?? null}
      actions={
        stockCan("create") && (
          <Button onClick={() => setCreating(true)}>
            <Icon name="add" size={18} />
            {ta("newPo")}
          </Button>
        )
      }
    >
      <OrdersCardLive list={list} />
      {creating && <OrderDialogLive onOpenChange={setCreating} onSent={list.reload} />}
    </StockFrame>
  )
}
