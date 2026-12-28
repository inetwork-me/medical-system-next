import * as React from "react"

import { getSalesAccountLookups, type ApiSalesAccountLookups } from "@/lib/api"
import type { AccountLookups } from "./account-dialogs-live"

/** The look-ups of the account dialogs, asked when the first one opens. A failed read, or one without a price list, is asked again at the next. */
export function useAccountLookups(): AccountLookups {
  const kept = React.useRef<Promise<ApiSalesAccountLookups> | null>(null)
  return React.useCallback((fresh) => {
    if (fresh || !kept.current) {
      const asked = getSalesAccountLookups().then((res) => res.data)
      kept.current = asked
      const forget = () => {
        if (kept.current === asked) kept.current = null
      }
      asked.then((d) => d.price_lists.length === 0 && forget(), forget)
    }
    return kept.current
  }, [])
}
