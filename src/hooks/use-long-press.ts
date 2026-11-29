"use client"

import * as React from "react"

/**
 * Long-press (default 500 ms) for touch cards: starts selection mode on mobile lists (design v9.5). Moving the finger
 * or lifting it early cancels. The click that follows a long-press is swallowed, so the card doesn't also open.
 * A short haptic tick confirms where the device supports it.
 */
export function useLongPress(onLongPress: () => void, { ms = 500, enabled = true }: { ms?: number; enabled?: boolean } = {}) {
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const fired = React.useRef(false)
  const start = React.useRef<{ x: number; y: number } | null>(null)

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  React.useEffect(() => cancel, [])

  if (!enabled) return {}
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      cancel()
      timer.current = setTimeout(() => {
        fired.current = true
        try {
          navigator.vibrate?.(15)
        } catch {}
        onLongPress()
      }, ms)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel()
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      // Touch browsers open the context menu on a long press; the press is ours.
      if (fired.current || timer.current) e.preventDefault()
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        e.preventDefault()
        e.stopPropagation()
        fired.current = false
      }
    },
  }
}
