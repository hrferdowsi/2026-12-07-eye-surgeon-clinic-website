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
import type { FooterPlace } from './components/footer.js'
import { TaskLayout, type PageType } from './components/layout.js'
import { visitIcs } from './ics.js'
import { dict, otherLang } from './i18n/index.js'
import { AbroadForm } from './pages/abroad-form.js'
import { BookingPage } from './pages/booking.js'
import { CheckPage } from './pages/check.js'
import { ErrorPage, errorHeading } from './pages/error.js'
import { FormNotices, RequestDonePage, RequestFormPage } from './pages/request.js'
import { TicketPage, ticketTitle } from './pages/ticket.js'
import { StaffConfirmPage } from './pages/staff/confirm.js'
import { StaffDayPage } from './pages/staff/day.js'
import { StaffBookingFormPage, StaffClosuresPage, StaffEditPage } from './pages/staff/forms.js'
import { StaffFindPage, StaffRequestsPage, StaffSignInPage } from './pages/staff/lists.js'
import type { StaffCtx } from './pages/staff/parts.js'
import { StaffWeekPage } from './pages/staff/week.js'
import { staffFa } from './i18n/staff.js'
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
      footer?: FooterPlace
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
      // W8: every page the server renders (forms, outcomes, errors) is dynamic: never indexed,
      // no canonical, not in the sitemap.
      noindex: true,
      children: createElement(TaskLayout, {
        ctx,
        pageType: opts.pageType,
        alternate: opts.alternate,
        ...(opts.footer === undefined ? {} : { footer: opts.footer }),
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

  // Staff pages (W9): Persian only, the staff stylesheet, never indexed, forms.js for the
  // dialogs and the 15 s rule; no site.js (no menu or scroll motion on the staff side).
  const staffCtx: StaffCtx = { config, areas: data.areas.fa }
  const staffPage = (title: string, body: ReactElement): string =>
    renderDocument({
      lang: 'fa',
      title: `${title} | ${staffFa.title}`,
      css: data.css.staff,
      font: asset(fontFor('fa').name),
      formsScript: asset('forms.js'),
      noindex: true,
      bodyClass: 'staff',
      children: body,
    })
  const t = staffFa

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
          footer: 'link',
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
          // DS-2, DS-22: a result shows the ticket, which carries the address.
          footer: vm.step === 'form' ? 'address' : 'link',
        },
        (ctx) => createElement(CheckPage, { ctx, vm }),
      ),
    error,
    staff: {
      signIn: (vm) => staffPage(t.signIn.heading, createElement(StaffSignInPage, { config, vm })),
      day: (vm) => staffPage(t.tabs.day, createElement(StaffDayPage, { ctx: staffCtx, vm })),
      find: (vm) => staffPage(t.find.heading, createElement(StaffFindPage, { ctx: staffCtx, vm })),
      requests: (vm) =>
        staffPage(t.requests.heading, createElement(StaffRequestsPage, { ctx: staffCtx, vm })),
      bookingForm: (vm) =>
        staffPage(
          vm.requestId === null ? t.bookingForm.heading : t.bookingForm.headingRequest,
          createElement(StaffBookingFormPage, { ctx: staffCtx, vm }),
        ),
      confirm: (vm) =>
        staffPage(
          vm.action === 'cancel' ? t.confirm.cancelYes : t.edit.deleteHeading,
          createElement(StaffConfirmPage, { ctx: staffCtx, vm }),
        ),
      edit: (vm) =>
        staffPage(
          vm.target.kind === 'booking' ? t.edit.booking : t.edit.request,
          createElement(StaffEditPage, { ctx: staffCtx, vm }),
        ),
      closures: (vm) =>
        staffPage(t.closures.heading, createElement(StaffClosuresPage, { ctx: staffCtx, vm })),
      week: (vm) => staffPage(t.tabs.week, createElement(StaffWeekPage, { ctx: staffCtx, vm })),
    },
  }
}
