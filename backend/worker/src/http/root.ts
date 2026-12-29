// `/`: the built home of the language chosen here (cr-11-T104; openapi.yaml Q18; R1a, BA-136, D56).
// The only place that looks at the country or the browser's languages for a language.
import { rootLanguage, type Lang } from '@clinic/shared/core'
import { prefsFrom, renewPrefs } from './preferences.js'
import type { RouteTable } from './routes.js'

/** The address env.ASSETS serves a file of `BuildManifest.homes` at: `public/en/index.html`,
 *  `en/index.html` and `/en/` are all `/en/`. */
export function assetPathOf(file: string, publicDir: string): string {
  const path = file.replace(/^\/+/, '')
  const inPublic = path.startsWith(`${publicDir}/`) ? path.slice(publicDir.length + 1) : path
  return `/${inPublic.replace(/(^|\/)index\.html$/, '$1')}`
}

export function registerRoot(
  routes: RouteTable,
  /** Optional only in the shared type: the build always writes it (Q18). */
  homes: Record<Lang, string> | undefined,
  publicDir: string,
): void {
  routes.get('/', async ({ ctx }) => {
    const lang = rootLanguage(ctx.config)({
      remembered: prefsFrom(ctx).lang,
      country: ctx.country,
      acceptLanguage: ctx.request.headers.get('accept-language'),
    })
    // The request's own headers go along, so If-None-Match is compared with this language's ETag.
    const home = homes?.[lang]
    if (home === undefined) throw new Error(`the build names no home for ${lang}`)
    const url = new URL(assetPathOf(home, publicDir), ctx.request.url)
    const file = await ctx.assets.fetch(
      new Request(url, { method: ctx.request.method, headers: ctx.request.headers }),
    )
    if (file.status !== 200 && file.status !== 304) {
      throw new Error(`no built home for ${lang} (${String(file.status)})`)
    }
    const response = new Response(file.body, file)
    response.headers.set('cache-control', 'private, no-cache')
    response.headers.append('vary', 'Cookie, Accept-Language')
    return renewPrefs(ctx, response)
  })
}
