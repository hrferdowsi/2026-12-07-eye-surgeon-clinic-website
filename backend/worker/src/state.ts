// The built public pages in the state of their language's online services (cr-11-T110;
// openapi.yaml Q20; BA-148, BA-159, BA-160; D58). The build writes each page once per state under
// /_state/<code>/; only the Worker reads those files, at the page's normal address.
import {
  NOTHING_OFF,
  stateCode,
  type Lang,
  type SwitchesOff,
  type SwitchesVM,
} from '@clinic/shared/core'
import type { D1Database, Fetcher } from './bindings.js'
import { switchesOff } from './db/index.js'
import { switchesVM } from './http/online.js'
import type { PageRenderer, PortalPagesRenderer } from './http/routes.js'

/** `/_state/` is not an address of the site, however it is spelled: every segment is looked at, an
 *  encoded slash or backslash included, so no spelling reaches the files from outside. */
export function isStatePath(path: string): boolean {
  return path.split(/\/|\\|%2f|%5c/i).some((segment) => segment.toLowerCase() === '_state')
}

// ---------- The state of the public rows ----------

/** How long a state read is used, and how long the one request that reads it again waits. */
const FRESH_MS = 30_000
const WAIT_MS = 300

export interface SwitchMemory {
  /** What is off, read at most 30 s ago: else read again, waiting 300 ms at most, and the last
   *  known state (nothing off before the first read) when that read is slow or fails. `keep` holds
   *  a slow read alive past the answer, so that its result still arrives. */
  read(
    db: D1Database,
    now: number,
    fault: (err: unknown) => void,
    keep?: (read: Promise<void>) => void,
  ): Promise<SwitchesOff>
  /** The last known state, without a read. */
  readonly last: () => SwitchesOff
}

/** One memory for a running copy of the Worker: one D1 read in 30 seconds however many pages are
 *  asked for. No request waits on another's read: the Workers runtime does not allow it. */
export function switchMemory(): SwitchMemory {
  let known: SwitchesOff = NOTHING_OFF
  let readAt: number | null = null
  let started = 0
  let kept = 0
  return {
    last: () => known,
    async read(db, now, fault, keep) {
      if (readAt !== null && now >= readAt && now - readAt < FRESH_MS) return known
      readAt = now
      const mine = ++started
      const load = switchesOff(db).then((off) => {
        // A slow read that ends after a newer one is dropped.
        if (mine > kept) [kept, known] = [mine, off]
      }, fault)
      keep?.(load)
      let timer: ReturnType<typeof setTimeout> | undefined
      const wait = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, WAIT_MS)
      })
      await Promise.race([load, wait])
      clearTimeout(timer)
      return known
    },
  }
}

// ---------- Built pages ----------

/** The language of a public page's address: its prefix, Persian without one (`/`, `/fa/`). */
export function stateLang(path: string): Lang {
  const found = /^\/(en|ar|tg)(?:\/|$)/.exec(path)
  return (found?.[1] as Lang | undefined) ?? 'fa'
}

/** env.ASSETS with a page (an address ending in `/`) served from its language's present state, under
 *  its own address and with that file's ETag; a page with no file of that state is served as built. */
export function stateAssets(assets: Fetcher, off: SwitchesOff): Fetcher {
  return {
    fetch: async (request) => {
      const url = new URL(request.url)
      const code = url.pathname.endsWith('/') ? stateCode(off, stateLang(url.pathname)) : null
      if (code !== null) {
        url.pathname = `/_state/${code}${url.pathname}`
        const { method, headers } = request
        const file = await assets.fetch(new Request(url, { method, headers }))
        if (file.status === 200 || file.status === 304) return file
      }
      return assets.fetch(request)
    },
  }
}

// ---------- Pages the Worker draws that only point to a form ----------

/** A view model with the state of its language's public rows while any of them is off, unless its
 *  handler set one. With all on the model is as before: web/ reads no `switches` as on. */
function pointing<V extends { switches?: SwitchesVM }>(
  vm: V,
  off: () => SwitchesOff,
  lang: Lang,
): V {
  const now = off()
  if (vm.switches !== undefined || stateCode(now, lang) === null) return vm
  return { ...vm, switches: switchesVM('public', lang, now) }
}

/** The confirmation, the request's and the check pages and the error pages get `switches`. The forms
 *  set their own, from a read of this request. */
export function withSwitches(renderer: PageRenderer, off: () => SwitchesOff): PageRenderer {
  return {
    ...renderer,
    ticket: (vm, lang) => renderer.ticket(pointing(vm, off, lang), lang),
    requestDone: (vm, lang) => renderer.requestDone(pointing(vm, off, lang), lang),
    check: (vm, lang) => renderer.check(pointing(vm, off, lang), lang),
    error: (vm, lang) => renderer.error(pointing(vm, off, lang), lang),
  }
}

/** Sign-in and sign-up, the portal's two public pages. */
export function portalWithSwitches(
  portal: PortalPagesRenderer,
  off: () => SwitchesOff,
): PortalPagesRenderer {
  const { account } = portal
  return {
    ...portal,
    account: {
      ...account,
      signIn: (vm) => account.signIn(pointing(vm, off, vm.lang)),
      signUp: (vm) => account.signUp(pointing(vm, off, vm.lang)),
    },
  }
}
