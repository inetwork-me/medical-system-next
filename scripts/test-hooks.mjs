// Unit-test loader (v16.0): lets `node --test` run TypeScript tests with no extra package. Node strips the types itself;
// this hook only resolves what the bundler resolves for the app: extensionless relative imports and the "@/" alias → src/.
import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"

const SRC = new URL("../src/", import.meta.url)
const EXT = [".ts", ".tsx", "/index.ts"]

registerHooks({
  resolve(specifier, context, next) {
    let target = null
    if (specifier.startsWith("@/")) target = new URL(specifier.slice(2), SRC)
    else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) target = new URL(specifier, context.parentURL)
    if (target && !existsSync(fileURLToPath(target))) {
      for (const ext of EXT) {
        const p = fileURLToPath(target) + ext
        if (existsSync(p)) return next(pathToFileURL(p).href, context)
      }
    }
    return next(target ? target.href : specifier, context)
  },
})
