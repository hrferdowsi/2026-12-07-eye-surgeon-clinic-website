// The renderer the server injects (contracts/shared-types.ts Renderer; architecture section 3,
// "The seam"), built from the build output already parsed. (cr-7-T1) Its whole import graph loads
// no `node:` module, so a Cloudflare Worker imports it as `@clinic/web/renderer` and passes the
// JSON modules it bundled; renderer.ts reads the same three files from disk for the Node server.
// Every function returns a whole document and never throws on a valid view model.
import {
  paths,
  type BuildManifest,
  type CoreLang,
  type Cr11Renderer,
  type ErrorVM,
  type Lang,
  type PortalRenderer,
  type Renderer,
  type SiteConfig,
  type StaffBookingFormVM,
  type StaffClosuresVM,
  type StaffConfirmVM,
  type StaffDayVM,
  type StaffEditVM,
  type StaffFindVM,
  type StaffRequestsVM,
  type StaffWeekVM,
  type SwitchesVM,
} from '@clinic/shared/core'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RenderData } from './render-data.js'
import type { PageContext } from './components/context.js'
import type { FooterPlace } from './components/footer.js'
import { TaskLayout, type PageType } from './components/layout.js'
import { visitIcs } from './ics.js'
import { coreDict, dict } from './i18n/index.js'
import { coreAlternates, coreLang, keyAlternates, type Alternates } from './i18n/langs.js'
import { installTgWords } from './locale-words.js'
import { AbroadForm } from './pages/abroad-form.js'
import { BookingPage } from './pages/booking.js'
import { CheckPage } from './pages/check.js'
import { ErrorPage, errorHeading } from './pages/error.js'
import { FormNotices, RequestDonePage, RequestFormPage } from './pages/request.js'
import { SwitchConfirmPage, switchQuestion, SwitchesPage } from './pages/staff/switches.js'
import { TicketPage, ticketTitle } from './pages/ticket.js'
import { switchesDict } from './i18n/switches.js'
import { StaffConfirmPage } from './pages/staff/confirm.js'
import { StaffDayPage } from './pages/staff/day.js'
import { StaffBookingFormPage, StaffClosuresPage, StaffEditPage } from './pages/staff/forms.js'
import { StaffFindPage, StaffRequestsPage, StaffSignInPage } from './pages/staff/lists.js'
import type { StaffCtx } from './pages/staff/parts.js'
import {
  StaffViewProvider,
  isPortalChrome,
  staffView,
  type AnyStaffChrome,
  type WithChrome,
} from './pages/staff/view.js'
import { StaffWeekPage } from './pages/staff/week.js'
import { staffFa, type StaffDict } from './i18n/staff.js'
import { renderDocument } from './shell.js'
import type { PortalCtx } from './components/portal-chrome.js'
import { portalDict, type PortalDict } from './i18n/portal.js'
import {
  OneTimePasswordPage,
  PasswordPage,
  SignInPage,
  SignUpPage,
} from './pages/account/account.js'
import {
  PortalAddPersonPage,
  PortalCancelPage,
  PortalChangePage,
  PortalDetailsPage,
  PortalHomePage,
  PortalVisitsPage,
} from './pages/portal/patient.js'
import { PortalBookDonePage, PortalBookPage } from './pages/portal/book.js'
import { PortalRecordPage } from './pages/portal/record.js'
import { StaffRecordPage } from './pages/staff/record.js'
import { StaffNewMessagePage } from './pages/staff/message-new.js'
import { StaffMessagesPage, StaffThreadPage } from './pages/staff/messages.js'
import { StaffFollowUpsPage } from './pages/staff/follow-ups.js'
import { visitsDict } from './i18n/visits.js'
import { AdminActPage, AdminProfilePage } from './pages/admin/act.js'
import { AdminNewUserPage, AdminUsersPage } from './pages/admin/admin.js'
import { ProfilePage } from './pages/account/profile.js'
import { StaffHomePage } from './pages/staff/home.js'
import { daysDict } from './i18n/days.js'
import { hoursDict } from './i18n/hours.js'
import { homeDict } from './i18n/home.js'
import {
  AdminAuditPage,
  AdminFiguresPage,
  AdminMergePage,
  StaffAdminRequestsPage,
  StaffChangeRequestsPage,
} from './pages/admin/admin-2.js'
import { AdminErasePage, AdminSealedPage, AdminSealedRecordPage } from './pages/admin/erase.js'
import { adminDict } from './i18n/admin.js'
import { admin2Dict } from './i18n/admin-2.js'
import { eraseDict } from './i18n/admin-erase.js'
import { StaffVersionsPage } from './pages/staff/versions.js'
import { notesDict } from './i18n/notes.js'
import { Suggestions } from './components/combo.js'
import { PortalErrorPage, portalErrorHeading } from './pages/portal/error.js'
import { StaffNewPatientPage, StaffSimilarPage } from './pages/staff/new-patient.js'
import { StaffLinkLoginPage } from './pages/staff/link-login.js'
import { StaffLinkPage } from './pages/staff/link.js'
import { StaffMovePage } from './pages/staff/move.js'
import { StaffUnlinkPage } from './pages/staff/unlink.js'
import { StaffDoctorsPage } from './pages/staff/doctors.js'
import { StaffHoursPage } from './pages/staff/hours.js'
import { withSwitches } from './components/service.js'
import { StaffDaysPage } from './pages/staff/days.js'
import { StaffCloseDayPage } from './pages/staff/close-day.js'
import { StaffOpenDayPage } from './pages/staff/open-day.js'
import { fontFor } from './styles/fonts.js'

export { parseRenderData, RENDER_DATA_FILE, type RenderData } from './render-data.js'

/** (cr-8-T14a) The cr-7 staff renderers: each takes the cr-7 `StaffChromeVM` (the Persian staff
 *  frame) or the portal's `PortalChromeVM` (the portal chrome, in `chrome.lang`). */
export interface StaffPagesRenderer {
  signIn: Renderer['staff']['signIn']
  day(vm: WithChrome<StaffDayVM>): string
  find(vm: WithChrome<StaffFindVM>): string
  requests(vm: WithChrome<StaffRequestsVM>): string
  bookingForm(vm: WithChrome<StaffBookingFormVM>): string
  confirm(vm: WithChrome<StaffConfirmVM>): string
  edit(vm: WithChrome<StaffEditVM>): string
  closures(vm: WithChrome<StaffClosuresVM>): string
  week(vm: WithChrome<StaffWeekVM>): string
}
/** What web/ gives the server: the contract's renderers, the staff ones widened (above). */
export type WebRenderer = Omit<Renderer, 'staff'> &
  PortalRenderer &
  Cr11Renderer & { staff: StaffPagesRenderer }

export interface RendererInputs {
  /** OUT_DIR/manifest.json, parsed: the served asset paths. */
  manifest: BuildManifest
  /** OUT_DIR/site.config.json, already through parseConfig from @clinic/shared/core. */
  config: SiteConfig
  /** OUT_DIR/web-render.json, parsed (parseRenderData checks its version). */
  renderData: RenderData
}

export function createRendererFrom({
  manifest,
  config,
  renderData: data,
}: RendererInputs): WebRenderer {
  // (cr-7-T14) The Tajik words made at build time: the Worker's Intl has none.
  installTgWords(data.locale?.tg)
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
      /** The same page in each language it exists in (the header's language control). */
      languages: Alternates
      /** `print`: a page with a slip and no form loads forms.js alone. */
      forms?: boolean | 'print'
      noindex?: boolean
      footer?: FooterPlace
      /** (DS-31) The menu's item for this page. */
      current?: string
      /** (cr-11-T160, Q20) What is on in this language, for the footer and the page. */
      switches?: SwitchesVM | undefined
    },
    body: (ctx: PageContext) => ReactElement,
  ): string {
    const ctx = withSwitches(ctxOf(lang), opts.switches)
    return renderDocument({
      lang,
      title: `${opts.title} | ${config.doctor.name[lang]}`,
      css: data.css.public,
      font: asset(fontFor(lang).name),
      siteScript: asset('site.js'),
      ...(opts.forms === 'print' ? { formsScript: asset('forms.js') } : {}),
      ...(opts.forms === true
        ? { formsScript: asset('forms.js'), scripts: [asset('fields.js')].filter((s) => s !== '') }
        : {}),
      // W8: every page the server renders (forms, outcomes, errors) is dynamic: never indexed,
      // no canonical, not in the sitemap.
      noindex: true,
      children: createElement(TaskLayout, {
        ctx,
        pageType: opts.pageType,
        languages: opts.languages,
        ...(opts.footer === undefined ? {} : { footer: opts.footer }),
        ...(opts.current === undefined ? {} : { current: opts.current }),
        children: body(ctx),
      }),
    })
  }

  // (bug cr-8-sit4-accessibility-1, openapi 1.13.0) With `chrome`, the portal document in
  // `chrome.lang` with the acting banner, sections and "Sign out"; else the public error page.
  const error = (vm: ErrorVM, lang: Lang): string => {
    const chrome = vm.chrome
    if (chrome !== undefined)
      return portalPage(
        chrome.lang,
        portalErrorHeading(vm, chrome.lang),
        (ctx) => createElement(PortalErrorPage, { ctx, vm, chrome }),
        { session: true, account: false },
      )
    return page(
      lang,
      {
        title: errorHeading(vm, lang),
        pageType: null,
        languages: keyAlternates(paths.home),
        // (BA-161) The same words whatever is switched off, as in the built 404.html and 500.html.
        footer: 'error',
        switches: vm.switches,
      },
      (ctx) => createElement(ErrorPage, { ctx, vm }),
    )
  }

  // Staff pages (W9): the staff stylesheet, never indexed, forms.js for the dialogs and the 15 s
  // rule; no site.js (no menu or scroll motion on the staff side).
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
  /** (cr-8-T14a) A cr-7 staff page: with the cr-7 chrome, the Persian staff document; with the
   *  portal's, the portal document in `chrome.lang` (P1, P2) with forms.js and session.js. The
   *  page reads its language, dates, paths and role from the staff view. */
  const staffDoc = (
    chrome: AnyStaffChrome,
    title: (t: StaffDict) => string,
    page: (ctx: StaffCtx) => ReactElement,
    // (cr-11-T48) `combo` where the page has a look-up, `fields` where it has names and phones.
    // `sees` where a message to a colleague is written.
    more: readonly ('combo' | 'fields' | 'sees')[] = [],
    css = data.css.portal,
  ): string => {
    const portal = isPortalChrome(chrome) ? chrome : null
    const lang: CoreLang = portal?.lang ?? 'fa'
    const view = staffView(config, lang, portal)
    const body = createElement(
      StaffViewProvider,
      { value: view },
      page({ config, areas: data.areas[lang] }),
    )
    if (portal === null) return staffPage(title(view.t), body)
    return renderDocument({
      lang,
      title: `${title(view.t)} | ${config.doctor.name[lang]}`,
      css: css ?? data.css.staff,
      font: asset(fontFor(lang).name),
      formsScript: asset('forms.js'),
      scripts: [asset('session.js'), ...more.map((n) => asset(`${n}.js`))].filter((x) => x !== ''),
      noindex: true,
      bodyClass: 'staff portal',
      children: body,
    })
  }

  // (cr-8-T6) Portal pages (P1, P2): Persian or English, the portal stylesheet, never indexed
  // (noindex here and X-Robots-Tag from the server), not in the sitemap or the service worker's
  // list; no site.js or seen.js. A signed-in page loads session.js (the idle warning); the
  // account pages load account.js (show the password, copy, print, sending, offline).
  const portalPage = (
    lang: CoreLang,
    title: string,
    body: (ctx: PortalCtx) => ReactElement,
    opts: { session: boolean; account: boolean; fields?: boolean; css?: string | undefined },
  ): string =>
    renderDocument({
      lang,
      title: `${title} | ${config.doctor.name[lang]}`,
      css: opts.css ?? data.css.portal ?? data.css.staff,
      font: asset(fontFor(lang).name),
      noindex: true,
      bodyClass: 'staff portal',
      scripts: [
        ...(opts.session ? [asset('session.js')] : []),
        ...(opts.account ? [asset('account.js')] : []),
        ...(opts.fields === true ? [asset('fields.js')] : []),
      ].filter((s) => s !== ''),
      children: body({ config, lang }),
    })
  /** (cr-8-T27) A patient page's title: never a patient's name or number (content/messages.md,
   *  "The patient page"). */
  const portalTitle = (lang: CoreLang, pick: (t: PortalDict) => string): string =>
    pick(portalDict(lang))
  const otp: PortalRenderer['account']['oneTimePassword'] = (vm) =>
    portalPage(
      vm.lang,
      portalDict(vm.lang).account.otpTitle,
      (ctx) => createElement(OneTimePasswordPage, { ctx, vm }),
      { session: vm.chrome !== null, account: true },
    )

  return {
    account: {
      profile: (vm) =>
        portalPage(
          vm.chrome.lang,
          homeDict(vm.chrome.lang).profile.title,
          (ctx) => createElement(ProfilePage, { ctx, vm }),
          { session: true, account: false },
        ),
      signIn: (vm) =>
        portalPage(
          vm.lang,
          portalDict(vm.lang).account.signInTitle,
          (ctx) => createElement(SignInPage, { ctx, vm }),
          { session: false, account: true },
        ),
      signUp: (vm) =>
        portalPage(
          vm.lang,
          portalDict(vm.lang).account.signUpTitle,
          (ctx) => createElement(SignUpPage, { ctx, vm }),
          { session: false, account: true, fields: true },
        ),
      oneTimePassword: otp,
      password: (vm) =>
        portalPage(
          vm.chrome.lang,
          vm.first
            ? portalDict(vm.chrome.lang).account.firstTitle
            : portalDict(vm.chrome.lang).account.changeHeading,
          (ctx) => createElement(PasswordPage, { ctx, vm }),
          { session: true, account: true },
        ),
    },
    // (cr-9-T4, bugs cr-8-audience-2-p1-4, -p1-6, cr-8-accessibility-p2-1; DS-88) every patient
    // page loads account.js too: P11 offline on its forms, the time step a week at a time, and
    // focus on a summary, a field or a notice the page marks
    portal: {
      home: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.siteTitle),
          (ctx) => createElement(PortalHomePage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true },
        ),
      visits: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.visits),
          (ctx) => createElement(PortalVisitsPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true },
        ),
      cancel: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.cancel),
          (ctx) => createElement(PortalCancelPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true },
        ),
      // (cr-8-T28) messages and the medical record
      record: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.record),
          (ctx) => createElement(PortalRecordPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true },
        ),
      details: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.details),
          (ctx) => createElement(PortalDetailsPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true },
        ),
      change: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.change),
          (ctx) => createElement(PortalChangePage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true, fields: true },
        ),
      addPerson: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.addPerson),
          (ctx) => createElement(PortalAddPersonPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true, fields: true },
        ),
      // (cr-8-T28) booking from the patient page and its confirmation
      book: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.book),
          (ctx) => createElement(PortalBookPage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true, css: data.css.book },
        ),
      bookDone: (vm) =>
        portalPage(
          vm.chrome.lang,
          portalTitle(vm.chrome.lang, (t) => t.pages.bookDone),
          (ctx) => createElement(PortalBookDonePage, { ctx, vm, areas: data.areas[ctx.lang] }),
          { session: true, account: true, css: data.css.book },
        ),
    },
    staffPortal: {
      home: (vm) =>
        staffDoc(
          vm.chrome,
          () => homeDict(vm.chrome.lang).title,
          () => createElement(StaffHomePage, { vm }),
        ),
      suggest: (vm) => renderToStaticMarkup(createElement(Suggestions, { vm })),
      linkLogin: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.rec.linkLogin.heading,
          () => createElement(StaffLinkLoginPage, { vm }),
          ['combo'],
        ),
      // (cr-11-T91) a new message to a colleague
      newMessage: (vm) =>
        staffDoc(
          vm.chrome,
          () => notesDict(vm.chrome.lang).inbox.new,
          () => createElement(StaffNewMessagePage, { vm }),
          ['combo', 'sees'],
        ),
      switches: (vm) =>
        staffDoc(
          // (1.27.0) The page itself says what the save changed.
          { ...vm.chrome, notice: null },
          () => switchesDict(vm.chrome.lang).title,
          () => createElement(SwitchesPage, { vm }),
          [],
          data.css.switches,
        ),
      switchConfirm: (vm) =>
        staffDoc(
          vm.chrome,
          () => switchQuestion(staffView(config, vm.chrome.lang, vm.chrome), vm),
          () => createElement(SwitchConfirmPage, { vm }),
          [],
          data.css.switches,
        ),
      link: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.visit.linkHeading,
          (ctx) => createElement(StaffLinkPage, { ctx, vm }),
          ['combo'],
        ),
      newPatient: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.record.heading,
          () => createElement(StaffNewPatientPage, { vm }),
          ['fields'],
        ),
      similar: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.record.similarHeading,
          () => createElement(StaffSimilarPage, { vm }),
        ),
      oneTimePassword: otp,
      record: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.rec.title,
          (ctx) => createElement(StaffRecordPage, { vm, ctx }),
          vm.body.section === 'details' && vm.body.canEdit
            ? ['fields']
            : // the "who sees this" line of a message to a colleague (MK-43)
              vm.body.section === 'messages'
              ? ['sees']
              : [],
          data.css.record,
        ),
      // (cr-8-T35) every earlier version of a note or message
      versions: (vm) =>
        staffDoc(
          vm.chrome,
          () => notesDict(vm.chrome.lang).versionsPage.title,
          () => createElement(StaffVersionsPage, { vm }),
        ),
      // (cr-8-T35, S55, DS-76) the Messages section and one thread
      messages: (vm) =>
        staffDoc(
          vm.chrome,
          () => notesDict(vm.chrome.lang).inbox.title,
          () => createElement(StaffMessagesPage, { vm }),
        ),
      thread: (vm) =>
        staffDoc(
          vm.chrome,
          () => notesDict(vm.chrome.lang).inbox.thread,
          () => createElement(StaffThreadPage, { vm }),
        ),
      // (cr-8-T36, R94) check-ups due
      followUps: (vm) =>
        staffDoc(
          vm.chrome,
          () => visitsDict(vm.chrome.lang).followUpsPage.title,
          () => createElement(StaffFollowUpsPage, { vm }),
        ),
      doctors: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.visit.hoursHeading,
          () => createElement(StaffDoctorsPage, { vm }),
        ),
      // (cr-8-T40 part 2, DS-79, DS-78) the requests to the admin and the changes of details
      adminRequests: (vm) =>
        staffDoc(
          vm.chrome,
          () =>
            vm.chrome.me.role === 'admin'
              ? admin2Dict(vm.chrome.lang).requests.titleAll
              : admin2Dict(vm.chrome.lang).requests.titleOwn,
          () => createElement(StaffAdminRequestsPage, { vm }),
        ),
      changeRequests: (vm) =>
        staffDoc(
          vm.chrome,
          () => admin2Dict(vm.chrome.lang).change.title,
          () => createElement(StaffChangeRequestsPage, { vm }),
        ),
    },
    admin: {
      // (cr-11-T38) a login's profile, with the reason and the start of acting
      profile: (vm) =>
        staffDoc(
          vm.chrome,
          () => homeDict(vm.chrome.lang).acting.title,
          () => createElement(AdminProfilePage, { vm }),
        ),
      // (cr-11-T55) deleting a patient's information, and the locked records; no tab names a patient
      erase: (vm) =>
        staffDoc(
          vm.chrome,
          () => eraseDict(vm.chrome.lang).title,
          () => createElement(AdminErasePage, { vm }),
          [],
          data.css.erase,
        ),
      sealed: (vm) =>
        staffDoc(
          vm.chrome,
          () => eraseDict(vm.chrome.lang).sealed.title,
          () => createElement(AdminSealedPage, { vm }),
        ),
      sealedRecord: (vm) =>
        staffDoc(
          vm.chrome,
          () => eraseDict(vm.chrome.lang).sealed.heading,
          (ctx) => createElement(AdminSealedRecordPage, { ctx, vm }),
          [],
          data.css.erase,
        ),
      // (cr-8-T40 part 1) the admin's home, users, new staff account and acting
      home: (vm) =>
        staffDoc(
          vm.chrome,
          () => homeDict(vm.chrome.lang).title,
          () => createElement(StaffHomePage, { vm }),
        ),
      users: (vm) =>
        staffDoc(
          vm.chrome,
          () => adminDict(vm.chrome.lang).users.title,
          () => createElement(AdminUsersPage, { vm }),
        ),
      newUser: (vm) =>
        staffDoc(
          vm.chrome,
          () => adminDict(vm.chrome.lang).newUser.title,
          () => createElement(AdminNewUserPage, { vm }),
        ),
      act: (vm) =>
        staffDoc(
          vm.chrome,
          () => homeDict(vm.chrome.lang).acting.title,
          () => createElement(AdminActPage, { vm }),
          ['combo'],
        ),
      // (cr-8-T40 part 2) merge (BA-55), history (R88), figures (DS-81)
      merge: (vm) =>
        staffDoc(
          vm.chrome,
          () => admin2Dict(vm.chrome.lang).merge.title,
          () => createElement(AdminMergePage, { vm }),
          ['combo'],
        ),
      audit: (vm) =>
        staffDoc(
          vm.chrome,
          () => admin2Dict(vm.chrome.lang).audit.title,
          () => createElement(AdminAuditPage, { vm }),
        ),
      figures: (vm) =>
        staffDoc(
          vm.chrome,
          () => admin2Dict(vm.chrome.lang).figures.title,
          () => createElement(AdminFiguresPage, { vm }),
        ),
    },
    booking: (vm, lang) =>
      page(
        lang,
        {
          switches: vm.switches,
          title: dict(lang).forms.booking.title,
          pageType: 'booking',
          languages: keyAlternates(paths.booking),
          forms: true,
          current: 'booking',
        },
        (ctx) => createElement(BookingPage, { ctx, vm }),
      ),
    ticket: (vm, lang) =>
      page(
        lang,
        {
          switches: vm.switches,
          title: ticketTitle(vm, lang),
          forms: 'print',
          pageType: 'booking',
          languages: keyAlternates((l) => paths.bookingDone(l, vm.viewKey)),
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
          switches: vm.switches,
          // The call request exists in Persian and English only (R43; routes, cr-2-T9).
          title:
            vm.kind === 'call'
              ? coreDict(coreLang(lang)).forms.request.heading
              : dict(lang).forms.abroad.heading,
          pageType: vm.kind === 'call' ? 'request' : 'abroad',
          languages:
            vm.kind === 'call' ? coreAlternates(paths.request) : keyAlternates(paths.abroad),
          // (cr-11-T19, R23) not in search results, and not in the sitemap
          noindex: vm.kind === 'call',
          forms: true,
        },
        (ctx) =>
          vm.kind === 'call'
            ? createElement(RequestFormPage, { ctx, vm })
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
          switches: vm.switches,
          title:
            vm.kind === 'call'
              ? coreDict(coreLang(lang)).forms.requestDone.heading
              : dict(lang).forms.requestDone.headingAbroad,
          pageType: 'request',
          languages: vm.kind === 'call' ? coreAlternates(paths.home) : keyAlternates(paths.home),
          noindex: true,
        },
        (ctx) => createElement(RequestDonePage, { ctx, vm }),
      ),
    check: (vm, lang) =>
      page(
        lang,
        {
          switches: vm.switches,
          title: dict(lang).forms.check.title,
          pageType: 'check',
          languages: keyAlternates(paths.check),
          forms: true,
          noindex: true,
          // DS-2, DS-22: a result shows the ticket, which carries the address.
          footer: vm.step === 'form' ? 'address' : 'link',
          ...(vm.step === 'form' ? { current: 'check' } : {}),
        },
        (ctx) => createElement(CheckPage, { ctx, vm }),
      ),
    error,
    staff: {
      // (cr-11-T126, cr-11-T127) working days, and the forms to close and to open one
      days: (vm) =>
        staffDoc(
          vm.chrome,
          () => {
            const d = daysDict(vm.chrome.lang)
            return vm.chrome.me.role === 'doctor' && vm.canChange ? d.own : d.title
          },
          () => createElement(StaffDaysPage, { vm }),
        ),
      closeDay: (vm) =>
        staffDoc(
          vm.chrome,
          () => daysDict(vm.chrome.lang).close,
          () => createElement(StaffCloseDayPage, { vm }),
        ),
      openDay: (vm) =>
        staffDoc(
          vm.chrome,
          () => daysDict(vm.chrome.lang).open,
          () => createElement(StaffOpenDayPage, { vm }),
        ),
      // (cr-11-T146) the question before a wrong link is removed
      unlink: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.visit.wrong.remove,
          () => createElement(StaffUnlinkPage, { vm }),
        ),
      // (cr-11-T133) a visit to another day, time or doctor
      move: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.visit.time.title,
          (ctx) => createElement(StaffMovePage, { ctx, vm }),
        ),
      hours: (vm) =>
        staffDoc(
          vm.chrome,
          () => {
            const h = hoursDict(vm.chrome.lang)
            return vm.own ? h.own : h.of(vm.doctor.name)
          },
          () => createElement(StaffHoursPage, { vm }),
          [],
          data.css.hours,
        ),
      signIn: (vm) =>
        staffPage(
          t.signIn.heading,
          createElement(
            StaffViewProvider,
            { value: staffView(config, 'fa', null) },
            createElement(StaffSignInPage, { config, vm }),
          ),
        ),
      day: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.tabs.day,
          (ctx) => createElement(StaffDayPage, { ctx, vm }),
        ),
      find: (vm) =>
        staffDoc(
          vm.chrome,
          // (bug cr-8-sit3-accessibility-2) In the portal chrome this is the Patients page, in
          // every state; the cr-7 chrome keeps "Find a booking".
          (d) => (isPortalChrome(vm.chrome) ? d.patients.heading : d.find.heading),
          (ctx) => createElement(StaffFindPage, { ctx, vm }),
          ['combo'],
        ),
      requests: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.requests.heading,
          (ctx) => createElement(StaffRequestsPage, { ctx, vm }),
        ),
      bookingForm: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => (vm.requestId === null ? d.bookingForm.heading : d.bookingForm.headingRequest),
          (ctx) => createElement(StaffBookingFormPage, { ctx, vm }),
          ['combo', 'fields'],
        ),
      confirm: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => (vm.action === 'cancel' ? d.confirm.cancelYes : d.edit.deleteHeading),
          (ctx) => createElement(StaffConfirmPage, { ctx, vm }),
        ),
      edit: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => (vm.target.kind === 'booking' ? d.edit.booking : d.edit.request),
          (ctx) => createElement(StaffEditPage, { ctx, vm }),
          ['fields'],
        ),
      closures: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.closures.heading,
          (ctx) => createElement(StaffClosuresPage, { ctx, vm }),
        ),
      week: (vm) =>
        staffDoc(
          vm.chrome,
          (d) => d.tabs.week,
          (ctx) => createElement(StaffWeekPage, { ctx, vm }),
        ),
    },
  }
}
