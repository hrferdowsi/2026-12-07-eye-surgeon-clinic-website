// `__Host-prefs` and POST /preferences/ (cr-11-T105; openapi.yaml Q19, /preferences/; R1b, BA-137,
// D57). The cookie holds only what the visitor chose: a language, and with the tick a country.
// Nothing is stored on the server and nothing is logged.
import {
  ALL_LANGS,
  one,
  paths,
  phoneReader,
  phoneRules,
  prefsOf,
  type FormBody,
  type Lang,
  type PhoneOpensVM,
  type Prefs,
  type SiteConfig,
} from '@clinic/shared/core'
import { addCookie, dropCookie, hostName, PREFS_SECONDS, readCookie } from './cookies.js'
import { sameOrigin } from './portal-kit.js'
import { answer, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

type Asked = Pick<Ctx, 'request' | 'production' | 'config'>

const rawPrefs = (ctx: Pick<Ctx, 'request' | 'production'>): string | null =>
  readCookie(ctx.request, hostName(ctx.production, 'prefs'))

export const prefsFrom = (ctx: Asked): Prefs => prefsOf(ctx.config).read(rawPrefs(ctx))

/** What a public phone field opens with: the remembered country with its tick on, else Iran. */
export function phoneOpens(ctx: Asked): PhoneOpensVM {
  const { country } = prefsFrom(ctx)
  return country === null ? { country: 'IR', remembered: false } : { country, remembered: true }
}

/** Writes `prefs`; with neither part left a cookie the browser holds is deleted. */
function store(ctx: Asked, response: Response, prefs: Prefs): Response {
  const value = prefsOf(ctx.config).write(prefs)
  if (value !== null) return addCookie(response, ctx.production, 'prefs', value, PREFS_SECONDS)
  return rawPrefs(ctx) === null ? response : dropCookie(response, ctx.production, 'prefs')
}

/** Q19 "Renewed": the same choices for another 180 days. Never sets one by itself. */
export function renewPrefs(ctx: Asked, response: Response): Response {
  const value = prefsOf(ctx.config).write(prefsFrom(ctx))
  return value === null
    ? response
    : addCookie(response, ctx.production, 'prefs', value, PREFS_SECONDS)
}

/** The country of the `tel` field as sent; null when there is no number to take it from. */
function countryOfTel(config: SiteConfig, body: FormBody): string | null {
  const number = one(body, 'tel').trim()
  if (number === '') return null
  const sent = (name: string): string | undefined =>
    body[name] === undefined ? undefined : one(body, name)
  const [country, cc, was] = [sent('tel_country'), sent('tel_cc'), sent('tel_was')]
  const read = phoneReader(phoneRules(config))({
    number,
    ...(country === undefined ? {} : { country }),
    ...(cc === undefined ? {} : { cc }),
    ...(was === undefined ? {} : { was }),
  })
  return read.ok ? read.country : null
}

/** For an accepted public form: with the tick the number's country is kept (Iran and `other` are
 *  never stored, so they remove it); without it the country is removed, except where
 *  `untickedRemoves` is false (the built abroad form cannot show what is remembered). */
export function rememberCountry(
  ctx: Asked,
  body: FormBody,
  response: Response,
  untickedRemoves = true,
): Response {
  const before = prefsFrom(ctx)
  if (one(body, 'remember_country') !== 'on') {
    return untickedRemoves ? store(ctx, response, { ...before, country: null }) : response
  }
  const country = countryOfTel(ctx.config, body)
  return country === null ? response : store(ctx, response, { ...before, country })
}

export function registerPreferences(routes: RouteTable): void {
  const path = paths.preferences()
  routes.get(path, () => Promise.resolve(seeOther('/')))
  routes.post(path, ({ ctx, body }) => {
    if (!sameOrigin(ctx.request)) return Promise.resolve(answer(403, null))
    const hasLang = body.lang !== undefined
    const hasNumber = body.number !== undefined
    const lang: Lang | undefined = ALL_LANGS.find((l) => l === one(body, 'lang'))
    const bad =
      (!hasLang && !hasNumber) ||
      (hasLang && lang === undefined) ||
      (hasNumber && one(body, 'number') !== 'off')
    if (bad) return Promise.resolve(answer(422, null))
    let response = answer(204, null)
    if (lang !== undefined) response = store(ctx, response, { ...prefsFrom(ctx), lang })
    if (hasNumber) response = dropCookie(response, ctx.production, 'number')
    return Promise.resolve(response)
  })
}
