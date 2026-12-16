// Flags hand-built button rows that will mirror in Arabic (v13.1): a `flex … gap-…` div whose next lines hold
// 2+ <Button> including a primary (no variant) or destructive one, with no ButtonGroup / GROUP_ROW / primaryFirst.
// Ignores src/app/[locale]/dev. Usage: npm run check:buttons
import fs from "node:fs"
import path from "node:path"

const ROOT = path.join(process.cwd(), "src")
const SKIP = path.join("src", "app", "[locale]", "dev")
const files = []
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p)
    else if (p.endsWith(".tsx")) files.push(p)
  }
}
walk(ROOT)

const hits = []
for (const f of files) {
  const rel = path.relative(process.cwd(), f)
  if (rel.startsWith(SKIP)) continue
  const lines = fs.readFileSync(f, "utf8").split("\n")
  lines.forEach((line, i) => {
    if (!/<div[^>]*className=\{?["'`][^"'`]*\bflex\b[^"'`]*\bgap-/.test(line)) return
    if (/GROUP_ROW|ButtonGroup|flex-col(?![^"'`]*(sm|md|lg|xl):flex-row)/.test(line)) return
    // The div's own children: until the indentation returns to the div's level.
    const indent = line.match(/^\s*/)[0].length
    const body = []
    for (let j = i + 1; j < Math.min(lines.length, i + 40); j++) {
      const l = lines[j]
      if (l.trim() && l.match(/^\s*/)[0].length <= indent) break
      body.push(l)
    }
    const text = body.join("\n")
    if (/ButtonGroup|GROUP_ROW|primaryFirst/.test(text)) return
    const buttons = [...text.matchAll(/<Button\b[^>]*>/g)].map((m) => m[0])
    if (buttons.length < 2) return
    const strong = buttons.filter((b) => !/variant=/.test(b) || /variant="destructive"/.test(b))
    const weak = buttons.filter((b) => /variant="(outline|secondary)"/.test(b))
    if (strong.length && weak.length) hits.push(`${rel}:${i + 1}`)
  })
}
if (hits.length) {
  console.log(`${hits.length} possible bare button row(s) — use <ButtonGroup> if one of these is a primary group:`)
  for (const h of hits) console.log("  " + h)
} else console.log("No bare button rows found.")
