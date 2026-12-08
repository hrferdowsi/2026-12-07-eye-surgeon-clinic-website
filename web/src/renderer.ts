// The renderer the server injects (contracts/shared-types.ts Renderer; architecture section 3,
// "The seam"). `createRenderer(outDir)` reads the build output once: manifest.json (served asset
// paths), site.config.json (the validated configuration) and web-render.json (the stylesheets as
// hashed, area names, licence images). Every function returns a whole document and never throws
// on a valid view model.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  paths,
  readBuiltConfig,
  type BuildManifest,
  type ErrorVM,
  type Lang,
  type Renderer,
} from '@clinic/shared'
import { createElement, type ReactElement } from 'react'
import { readRenderData } from './build/render-data.js'
import type { PageContext } from './components/context.js'
import { TaskLayout, type PageType } from './components/layout.js'
import { visitIcs } from './ics.js'
import { dict, otherLang } from './i18n/index.js'
import { AbroadForm } from './pages/abroad-form.js'
import { BookingPage } from './pages/booking.js'
import { CheckPage } from './pages/check.js'
import { ErrorPage, errorHeading } from './pages/error.js'
import { FormNotices, RequestDonePage, RequestFormPage } from './pages/request.js'
import { TicketPage, ticketTitle } from './pages/ticket.js'
import { renderDocument } from './shell.js'
import { fontFor } from './styles/fonts.js'

function readManifest(outDir: string): BuildManifest {
  // Written by this package's build next to web-render.json; read once at start.
  return JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as BuildManifest
}

export function createRenderer(outDir: string): Renderer {
  const manifest = readManifest(outDir)
  const config = readBuiltConfig(outDir)
  const data = readRenderData(outDir)
  const asset = (name: string) => manifest.assets[name] ?? ''
  const host = new URL(config.site.url).hostname

  const ctxOf = (lang: Lang): PageContext => ({
    config,
    lang,
    areas: data.areas[lang],
    articles: [],
    images: new Map(Object.entries(data.images)),
  })

  /** A task page: the shell with the forms script, the task layout and the page's body. */
  function page(
    lang: Lang,
    opts: {
      title: string
      pageType: PageType | null
      alternate: string
      forms?: boolean
      noindex?: boolean
    },
    body: (ctx: PageContext) => ReactElement,
  ): string {
    const ctx = ctxOf(lang)
    return renderDocument({
      lang,
      title: `${opts.title} | ${config.doctor.name[lang]}`,
      css: data.css.public,
      font: asset(fontFor(lang).name),
      siteScript: asset('site.js'),
      ...(opts.forms === true ? { formsScript: asset('forms.js') } : {}),
      alternate: { lang: otherLang(lang), href: opts.alternate },
      ...(opts.noindex === true ? { noindex: true } : {}),
      children: createElement(TaskLayout, {
        ctx,
        pageType: opts.pageType,
        alternate: opts.alternate,
        children: body(ctx),
      }),
    })
  }

  const error = (vm: ErrorVM, lang: Lang): string =>
    page(
      lang,
      { title: errorHeading(vm, lang), pageType: null, alternate: paths.home(otherLang(lang)) },
      (ctx) => createElement(ErrorPage, { ctx, vm }),
    )

  const staffPending = (): string => error({ status: 503 }, 'fa')

  return {
    booking: (vm, lang) =>
      page(
        lang,
        {
          title: dict(lang).forms.booking.title,
          pageType: 'booking',
          alternate: paths.booking(otherLang(lang)),
          forms: true,
        },
        (ctx) => createElement(BookingPage, { ctx, vm }),
      ),
    ticket: (vm, lang) =>
      page(
        lang,
        {
          title: ticketTitle(vm, lang),
          pageType: 'booking',
          alternate: paths.bookingDone(otherLang(lang), vm.viewKey),
          noindex: true,
        },
        (ctx) => createElement(TicketPage, { ctx, vm }),
      ),
    visitIcs: (vm, lang) => visitIcs(vm, lang, config, host),
    requestForm: (vm, lang) =>
      page(
        lang,
        {
          title:
            vm.kind === 'call' ? dict(lang).forms.request.heading : dict(lang).forms.abroad.heading,
          pageType: vm.kind === 'call' ? 'request' : 'abroad',
          alternate:
            vm.kind === 'call' ? paths.booking(otherLang(lang)) : paths.abroad(otherLang(lang)),
          forms: true,
        },
        (ctx) =>
          vm.kind === 'call'
            ? createElement(RequestFormPage, { ctx, form: vm.form })
            : createElement(
                'div',
                { className: 'stack' },
                createElement(AbroadForm, { ctx, form: vm.form }),
                createElement(FormNotices, { ctx }),
              ),
      ),
    requestDone: (vm, lang) =>
      page(
        lang,
        {
          title:
            vm.kind === 'call'
              ? dict(lang).forms.requestDone.heading
              : dict(lang).forms.requestDone.headingAbroad,
          pageType: 'request',
          alternate: paths.home(otherLang(lang)),
          noindex: true,
        },
        (ctx) => createElement(RequestDonePage, { ctx, vm }),
      ),
    check: (vm, lang) =>
      page(
        lang,
        {
          title: dict(lang).forms.check.title,
          pageType: 'check',
          alternate: paths.check(otherLang(lang)),
          forms: true,
          noindex: true,
        },
        (ctx) => createElement(CheckPage, { ctx, vm }),
      ),
    error,
    // The staff pages are a later task; until then each answers with the fault page.
    staff: {
      signIn: staffPending,
      day: staffPending,
      find: staffPending,
      requests: staffPending,
      bookingForm: staffPending,
      confirm: staffPending,
      edit: staffPending,
      closures: staffPending,
      week: staffPending,
    },
  }
}
