import * as React from "react"

/**
 * v12.5 · Button groups read primary → secondary → ⋯ from the reading start: in Arabic the primary is the RIGHTMOST
 * button, in English it stays at the right end too (the end of the group).
 *
 * Pages pass their buttons in the long-standing visual order [⋯, secondary, primary] (primary last). `primaryFirst`
 * turns that into the logical order [primary, secondary, ⋯] — also the keyboard and screen-reader order — and the
 * group lays it out with `GROUP_ROW` (row-reverse in LTR, row in RTL), so in both languages the primary sits at the right.
 * Position the group with logical properties (ms-auto, justify-self-end), never by flipping it.
 */
export function primaryFirst(children: React.ReactNode): React.ReactNode[] {
  const flat: React.ReactNode[] = []
  const walk = (node: React.ReactNode) => {
    React.Children.forEach(node, (c) => {
      if (React.isValidElement(c) && c.type === React.Fragment) walk((c.props as { children?: React.ReactNode }).children)
      else if (c !== null && c !== undefined && c !== false && c !== true && c !== "") flat.push(c)
    })
  }
  walk(children)
  return flat.reverse().map((c, i) => (React.isValidElement(c) ? React.cloneElement(c, { key: c.key ?? `g${i}` }) : c))
}

/** Row layout for a primary-first group: the first item (primary) lands at the right in both directions. */
export const GROUP_ROW = "flex ltr:flex-row-reverse rtl:flex-row"
