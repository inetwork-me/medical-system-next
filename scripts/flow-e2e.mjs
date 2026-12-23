// Drives guided flows end to end through CDP with real mouse and keyboard.
// usage: node scripts/flow-e2e.mjs <outdir> <width> <locale> <flowId>[,<flowId>...] [scripts/flow-inputs/<module>.json]  (env FLOW_BASE, CHROME)
// inputs.json: { "<flowId>.<stepKey>": "text to type" | {"option": "text in option"} | {"skip": true} }
// For each flow: starts it from /dashboard, then per step reads the guide card (data-flow-run/-target/-advance),
// does what the step asks, and waits for the guide to move on. Ends at the done card (pass) or reports where it stuck.
import { spawn } from "node:child_process"
import { writeFileSync, mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const [out, width, locale, ids, inputsFile] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const INPUTS = inputsFile && existsSync(inputsFile) ? JSON.parse(readFileSync(inputsFile, "utf8")) : {}
const BASE = process.env.FLOW_BASE || "http://localhost:3200"
const UPLOAD = join(tmpdir(), "flow-e2e-upload.pdf")
writeFileSync(UPLOAD, "%PDF-1.4\n%test\n")
// A throwaway Chrome profile, deleted on exit (each one is ~30 MB; leaving them filled the temp drive).
const PROFILE = mkdtempSync(join(tmpdir(), "cdp-"))
const cleanup = () => { try { chrome.kill() } catch {} ; for (let k = 0; k < 10; k++) { try { rmSync(PROFILE, { recursive: true, force: true }); break } catch { const t = Date.now(); while (Date.now() - t < 300) {} } } }
process.on("exit", cleanup)
process.on("SIGINT", () => process.exit(130))
process.on("SIGTERM", () => process.exit(143))
const port = 9300 + Math.floor(Math.random() * 600)
const chrome = spawn(process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", "--disable-gpu", `--user-data-dir=${PROFILE}`, "about:blank"], { stdio: "ignore" })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 60 && !target; i++) {
  await sleep(200)
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page") } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let mid = 0
const pending = new Map()
const errors = []
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
  else if (d.method === "Page.javascriptDialogOpening") ws.send(JSON.stringify({ id: ++mid, method: "Page.handleJavaScriptDialog", params: { accept: true } }))
  else if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300))
}
const send = (method, params = {}) => new Promise((r) => { const i = ++mid; pending.set(i, r); setTimeout(() => { if (pending.has(i)) { pending.delete(i); r({}) } }, 15000); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (expr) => { const r = await Promise.race([new Promise((r)=>setTimeout(()=>r({}),8000)), send("Runtime.evaluate", { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true })]); return r.result?.result?.value }
await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable")
await send("Network.setCookie", { name: "ms_session", value: "1", url: BASE, path: "/" })
const W = Number(width), H = W < 768 ? 844 : 900
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 })
if (W < 768) await send("Emulation.setTouchEmulationEnabled", { enabled: false })

const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, `${name}.png`), Buffer.from(s.result.data, "base64")) }
const card = () => ev(`const c=document.querySelector('[data-flow-card]'); if(!c) return null; return {run:c.dataset.flowRun, step:c.dataset.flowStep, target:c.dataset.flowTarget, adv:c.dataset.flowAdvance, pill:!c.querySelector('h2')||c.className.includes('rounded-full'), text:c.innerText.slice(0,160)}`)

/** Centre of the first visible match, scrolled into view; null when none. */
const point = (sel) => ev(`
  const vis=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
  let el=null; try{ el=[...document.querySelectorAll(${JSON.stringify(sel)})].find(vis) }catch(e){ return {err:String(e)} }
  if(!el) return null;
  el.scrollIntoView({block:'center',inline:'center'}); await new Promise(r=>setTimeout(r,250));
  const rad=!el.matches('[role=radio]')&&[...el.querySelectorAll('[role=radio]')].filter(vis); const days=[...el.querySelectorAll('[role=grid] td:not([data-outside]):not([data-disabled]) button:not([disabled])')].filter(vis); const aim=days.length?(days.find(b=>!b.closest('[data-selected=true]'))||days[0]):(rad&&rad.length)?(rad.find(b=>b.getAttribute('aria-checked')!=='true')||rad[0]):el; const r=aim.getBoundingClientRect(); const x=Math.round(r.left+r.width/2), y=Math.round(r.top+Math.min(r.height/2, 20));
  const f = el.matches('input,textarea') ? el : el.querySelector('input:not([type=hidden]):not([type=file]),textarea');
  const combo = el.matches('button[role=combobox]') ? el : el.querySelector('button[role=combobox]');
  const check = el.matches('[role=checkbox],[role=switch],input[type=checkbox]') ? el : el.querySelector('[role=checkbox],[role=switch],input[type=checkbox]');
  const kind = combo ? 'combo' : f ? 'text' : check ? 'check' : 'other';
  let fx=x, fy=y; const fe = combo||f||check; if(fe){ const q=fe.getBoundingClientRect(); fx=Math.round(q.left+q.width/2); fy=Math.round(q.top+q.height/2) }
  return {x, y, fx, fy, kind, value: f ? f.value : ''}`)

const click = async (x, y, onToast = false) => {
  // a toast sitting over the spot (phones show them at the top): close toasts so the press reaches the page
  if (!onToast && await ev(`const e=document.elementFromPoint(${x},${y}); return !!(e&&e.closest('[data-toast-id]'))`)) { await closeToasts(); await sleep(500) }
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
  await sleep(60)
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
}
// {"longPress": true} on a step: hold the press (phones start picking on a long press; a click on wide screens).
const hold = async (x, y) => {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
  await sleep(800)
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
}
const key = async (k, code, vk, mods = 0) => {
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers: mods })
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: mods })
}
const cardButton = (re) => ev(`const c=document.querySelector('[data-flow-card]'); if(!c) return null; const b=[...c.querySelectorAll('button')].find(b=>${re}.test(b.innerText.trim())&&!b.disabled); if(!b) return null; const r=b.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)}`)
const NEXT = "/^(Next|Finish|التالي|خلصت)$/"
// Next/Finish: a tap; if the card moved under the tap (phones: the bar under it shows/hides), press the button directly.
const pressNext = async () => {
  const before = (await card())?.run
  const b = await cardButton(NEXT); if (!b) return false
  await click(b.x, b.y); await sleep(700)
  if ((await card())?.run === before) await ev(`const c=document.querySelector('[data-flow-card]'); const b=c&&[...c.querySelectorAll('button')].find(b=>${NEXT}.test(b.innerText.trim())&&!b.disabled); if(b) b.click(); return true`)
  return true
}

const waitMove = async (from, ms = 9000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    await sleep(250)
    const c = await card()
    if (!c || c.run !== from) return c
  }
  return await card()
}
// Toasts pause while the (headless) pointer rests on them, so they can sit over the next target: close them all.
const closeToasts = () => ev(`for (const b of [...document.querySelectorAll('[data-toast-id] button[aria-label]')].reverse()) b.click(); return true`)
const skipTour = () => ev(`for(let k=0;k<4;k++){const b=[...document.querySelectorAll('button')].find(x=>/^(Skip tour|تخطّ الجولة)$/.test(x.textContent.trim())); if(!b) break; b.click(); await new Promise(r=>setTimeout(r,300))}`)

const results = []
for (const id of ids.split(",")) {
  errors.length = 0
  await send("Page.navigate", { url: `${BASE}/${locale}/dashboard` })
  await sleep(5000)
  await skipTour()
  await ev(`sessionStorage.setItem('ms.flow.run', JSON.stringify({id:${JSON.stringify(id)},i:0,status:'active',startedAt:new Date().toISOString()})); window.dispatchEvent(new Event('ms:flow'))`)
  // No flow starts on the dashboard: wait for the guide to open the first step's page, so a look-alike target on the
  // dashboard (a patient row, a New request button) isn't clicked first.
  for (let k = 0; k < 40; k++) { await sleep(250); const p = await ev("return location.pathname"); if (p && !/\/dashboard$/.test(p)) break }
  await sleep(800)
  let ok = false, why = "", guard = 0, last = ""; const t0 = Date.now()
  while (guard++ < 80) {
    if (Date.now() - t0 > 150000) { why = "timed out"; break }
    let c = await card()
    if (!c) { await sleep(1500); c = await card(); if (!c) { why = "no guide card"; break } }
    const [, i, status] = c.run.split(":")
    if (status === "done") { ok = true; break }
    if (status === "missing") { why = `step ${i} (${c.step}) not available`; break }
    await skipTour()
    // {"clickFirst": ["Button text regex" | "[css selector]", …]} on a step: press those first (a toast action, then its dialog), one shot each.
    const pre = INPUTS[`${id}.${c.step}`]
    if (pre && pre.clickFirst && !pre._done) {
      pre._done = true
      for (const [n, what] of pre.clickFirst.entries()) {
        let q = await ev(`const W=${JSON.stringify(what)}; const e = W.startsWith("[") ? [...document.querySelectorAll(W)].find(x=>x.getBoundingClientRect().width>0) : [...document.querySelectorAll("button,a")].find(b=>new RegExp("^("+W+")$").test(b.innerText.trim())&&!b.closest("[data-flow-card]")); if(!e) return null; e.scrollIntoView({block:"center"}); await new Promise(r=>setTimeout(r,400)); const r=e.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}`)
        // a list option that isn't there yet (popover still opening, or the opening click was lost): open again once
        if (!q && n > 0) { await sleep(1200); q = await ev(`const W=${JSON.stringify(what)}; const e=document.querySelector(W); if(!e) return null; e.scrollIntoView({block:"center"}); const r=e.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}`) }
        if (!q) { why = `step ${i} (${c.step}) clickFirst not found: ${what}`; break }
        await click(q.x, q.y, true); await sleep(1500); await shot(`${id}-${locale}-${W}-pre${n}`)
      }
      if (why) break
    }
    // wait for the target to show
    // (re-reading the card: the guide skips an optional step whose target isn't on this screen size)
    let p = null, moved = false
    for (let k = 0; k < 40 && c.target; k++) {
      p = await point(c.target); if (p && !p.err) break
      await sleep(300)
      const now = await card(); if (now && now.run !== c.run) { moved = true; break }
    }
    if (moved) continue
    const spec = INPUTS[`${id}.${c.step}`]
    if (spec && spec.skip) { await pressNext(); await waitMove(c.run); continue }
    if (c.adv === "next") { await sleep(300); await pressNext() }
    else if (!p || p.err) { why = `step ${i} (${c.step}) target not found: ${c.target} ${p?.err ?? ""}`; break }
    else if (c.adv === "input") {
      if (p.kind === "combo") {
        await click(p.fx, p.fy); await sleep(500)
        const want = spec && spec.option
        const o = await ev(`const os=[...document.querySelectorAll('[role=option]')].filter(o=>o.getAttribute('aria-disabled')!=='true'); const o=${want ? `os.find(o=>o.innerText.includes(${JSON.stringify(want)}))` : "os.find(o=>o.getAttribute('aria-selected')!=='true')||os[0]"}; if(!o) return null; o.scrollIntoView({block:'center'}); const r=o.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}`)
        if (o) await click(o.x, o.y)
        await sleep(400)
      } else if (p.kind === "check") { await click(p.fx, p.fy) }
      else if (p.kind === "text") {
        const val = typeof spec === "string" ? spec : null
        await click(p.fx, p.fy); await sleep(450)
        // A picker that opened from the field (date of birth, date fields): type into its own input instead.
        const pk = await ev(`const L=[...document.querySelectorAll('[role=dialog],[data-radix-popper-content-wrapper],[data-vaul-drawer]')].filter(n=>!n.closest('[data-flow-host]')&&!n.hasAttribute('data-flow-card')&&n.getBoundingClientRect().width>0); const tgt=document.activeElement; const host=L.find(n=>!n.contains(document.querySelector(${JSON.stringify(c.target)}))); if(!host) return null; const i=host.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=file])'); if(!i) return null; i.focus(); i.select(); return true`)
        if (pk || val !== null || !p.value) {
          await ev(`const e=document.activeElement; if(e&&(e.tagName==='INPUT'||e.tagName==='TEXTAREA')) e.select()`)
          await key("Backspace", "Backspace", 8)
          await send("Input.insertText", { text: val ?? "Test note" })
          if (pk) { await sleep(200); await key("Enter", "Enter", 13); await sleep(300); const ap = await ev(`const b=[...document.querySelectorAll("[role=dialog] button,[data-radix-popper-content-wrapper] button")].find(b=>/^(Apply|تطبيق)$/.test(b.innerText.trim())&&!b.closest("[data-flow-card]")); if(!b) return null; const r=b.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}`); if (ap) await click(ap.x, ap.y) }
        }
        await sleep(400)
      } else await click(p.fx, p.fy)
      let m = await waitMove(c.run, 1500)
      if (m && m.run === c.run) { await pressNext(); m = await waitMove(c.run, 2500) }
      if (m && m.run === c.run) { await key("Enter", "Enter", 13); m = await waitMove(c.run, 2500) }
      if (m && m.run === c.run) { why = `step ${i} (${c.step}) input didn't finish (${p.kind})`; break }
      continue
    } else if (await ev(`const t=document.querySelector(${JSON.stringify(c.target)}); return !!(t&&t.querySelector("input[type=file]"))`)) {
      const d = await send("DOM.getDocument", { depth: 0 }); const q = await send("DOM.querySelector", { nodeId: d.result.root.nodeId, selector: c.target + " input[type=file]" })
      await send("DOM.setFileInputFiles", { nodeId: q.result.nodeId, files: [UPLOAD] })
    } else if (spec && spec.longPress) { await hold(p.x, p.y) }
    else { await click(p.x, p.y) }
    const m = await waitMove(c.run)
    if (m && m.run === c.run) {
      // a click step whose click opened a picker first (Radix): try once more
      if (last === c.run) { why = `step ${i} (${c.step}) stuck (${c.adv}) on ${c.target}`; break }
      last = c.run
      // maybe a toast covered the target: close toasts (and move the pointer off them) before the retry
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await closeToasts(); await sleep(600)
    }
  }
  const c = await card()
  await shot(`${id}-${locale}-${W}${ok ? "" : "-FAIL"}`)
  results.push({ id, ok, why, at: c?.run, errors: [...new Set(errors)].slice(0, 3) })
  console.log(ok ? "PASS" : "FAIL", id, locale, W, why, errors.length ? "JS-ERR " + errors[0] : "")
  // close the done card / exit
  await ev(`sessionStorage.removeItem('ms.flow.run'); window.dispatchEvent(new Event('ms:flow'))`)
}
writeFileSync(join(out, `results-${locale}-${W}.json`), JSON.stringify(results, null, 1))
ws.close(); chrome.kill()
process.exit(0)
