// The Cloudflare Worker (cr-7-T2): until cr-7-T3 adds the routes, every request goes to the built
// files (Workers static assets), so the root wrangler.toml's `main` resolves.
import type { Env } from './bindings.js'

// eslint-disable-next-line no-restricted-syntax -- Workers need a default export
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.ASSETS.fetch(request)
  },
}
