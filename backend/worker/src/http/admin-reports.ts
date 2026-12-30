// The admin's users table, its export and the audit log view (cr-8-T38; R84, R88, BA-76, BA-79;
// openapi.yaml /{plang}/staff/admin/users/, /users/page/{n}/, /users/export/, /audit/,
// /audit/page/{n}/; P8, P12, P14, P15; architecture 3.9 "CSV export"). Filters travel only in a
// POST body (P9), so nothing about a person is ever in an address; a filtered list pages by POST
// with `page` (1.12.0, change request admin-filters): past the last page, the last page. Admin
// only (P8: the /staff/admin/ area).
import {
  portalPaths,
  tehranDate,
  toInstant,
  type CoreLang,
  type AdminUsersVM,
  type FieldError,
  type FormValues,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { linkedRecordsOf } from '../db/index.js'
import {
  AUDIT_PER_PAGE,
  auditDoctors,
  auditFilterForm,
  auditPage,
  auditRowsVM,
  NO_AUDIT_FILTER,
  type AuditFilter,
} from '../reports/audit.js'
import { csv } from '../reports/csv.js'
import { pageField } from '../reports/filter.js'
import {
  filterNames,
  lockedLoginIds,
  NO_FILTER,
  userRowVM,
  usersCsvRows,
  usersFilterForm,
  usersPage,
  USERS_PER_PAGE,
  type UsersFilter,
} from '../reports/users.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { freshToken, LANGS, notFoundIn, sessionOf } from './portal-staff.js'
import { answer, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

/** `/page/{n}/`: 1 to 999999, else not a page. */
const pageOf = (text: string | undefined): number | null =>
  /^[1-9]\d{0,5}$/.test(text ?? '') ? Number(text) : null

const pagesOf = (total: number, per: number) => Math.max(1, Math.ceil(total / per))

async function lockedOf(ctx: Ctx): Promise<number[]> {
  return lockedLoginIds(ctx.db, ctx.now)
}

/** How a page past the last one answers: 404 on `/page/{n}/`, the last page on a filter POST. */
type Past = 'not_found' | 'last'

async function usersView(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  wanted: number,
  past: Past,
  filter: UsersFilter,
  values: FormValues,
  errors: FieldError[] = [],
  form?: AdminUsersVM['form'],
  reused: number | null = null,
): Promise<Response> {
  const locked = await lockedOf(ctx)
  let page = wanted
  const [chrome, firstFound] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    usersPage(ctx.db, filter, locked, page),
  ])
  let found = firstFound
  const pages = pagesOf(found.total, USERS_PER_PAGE)
  if (page > pages) {
    if (past === 'not_found') return notFoundIn(ctx, lang)
    page = pages
    found = await usersPage(ctx.db, filter, locked, page)
  }
  // (1.19.0, bug cr-8-c16-regression-1, WCAG 3.3.1) A form naming a login that is not on this
  // page lists its row first, so its error shows beside it (as act.ts does with `chosen`).
  const named = form === undefined ? undefined : form.values.login
  const id = typeof named === 'string' ? idOf(named) : null
  let rows = found.rows
  if (id !== null && !rows.some((r) => r.id === id)) {
    const one = await usersPage(ctx.db, { ...NO_FILTER, login: id }, locked, 1)
    rows = [...one.rows, ...rows]
  }
  const set = new Set(locked)
  const records = await linkedRecordsOf(
    ctx.db,
    rows.map((r) => r.id),
  )
  return portalPage(
    status,
    portalRenderer(ctx).admin.users({
      chrome,
      rows: rows.map((r) => userRowVM(r, lang, set, records.get(r.id) ?? [])),
      page,
      pages,
      total: found.total,
      filter: values,
      // (1.13.0, change request admin-filter-errors) [] unless the filter answered 422.
      errors,
      ...(form === undefined ? {} : { form }),
      // (1.27.10, P12) The one-use token of the rows' "new password" forms.
      issue: { token: freshToken(), reused },
    }),
  )
}

/** (1.18.0, bugs cr-8-sit10-accessibility-1, -mobile-3) The users table's first page, unfiltered,
 *  answering a row's form: a users op's 409 (`form.problem`) or a new password's 422. The login
 *  `form.values.login` names is listed first when it is not on that page (1.19.0). */
export function usersWithForm(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: NonNullable<AdminUsersVM['form']>,
  reused: number | null = null,
): Promise<Response> {
  return usersView(ctx, lang, status, 1, 'last', NO_FILTER, {}, [], form, reused)
}

async function auditView(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  wanted: number,
  past: Past,
  filter: AuditFilter,
  values: FormValues,
  errors: FieldError[] = [],
): Promise<Response> {
  let page = wanted
  const [chrome, firstFound] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    auditPage(ctx.db, filter, page),
  ])
  let found = firstFound
  const pages = pagesOf(found.total, AUDIT_PER_PAGE)
  if (page > pages) {
    if (past === 'not_found') return notFoundIn(ctx, lang)
    page = pages
    found = await auditPage(ctx.db, filter, page)
  }
  const rows = await auditRowsVM(ctx.db, found.lines, lang)
  return portalPage(
    status,
    portalRenderer(ctx).admin.audit({
      chrome,
      rows,
      doctors: await auditDoctors(ctx.db, ctx.config, rows, lang),
      page,
      pages,
      filter: values,
      errors,
    }),
  )
}

function registerUsers(routes: RouteTable, lang: CoreLang): void {
  const users = portalPaths.admin.users(lang)
  routes.get(
    users,
    ({ ctx }) => usersView(ctx, lang, 200, 1, 'not_found', NO_FILTER, {}),
    'admin.users',
  )
  routes.post(
    users,
    async ({ ctx, body }) => {
      const form = usersFilterForm(body, lang)
      if (!form.ok) return usersView(ctx, lang, 422, 1, 'last', NO_FILTER, form.values, form.errors)
      return usersView(ctx, lang, 200, pageField(body), 'last', form.filter, form.values)
    },
    'admin.users',
  )
  onlyMethods(routes, users, true)

  const pagePath = `${users}page/:n/`
  routes.get(
    pagePath,
    ({ ctx, params }) => {
      const n = pageOf(params.n)
      return n === null
        ? Promise.resolve(notFoundIn(ctx, lang))
        : usersView(ctx, lang, 200, n, 'not_found', NO_FILTER, {})
    },
    'admin.users',
  )
  onlyMethods(routes, pagePath, false)

  // P12: a once-only answer, the filtered rows as CSV; audited (R84, R88) with the names of the
  // filters used, never their values. Opened by GET: the users page.
  const exportPath = portalPaths.admin.export(lang)
  routes.get(exportPath, () => Promise.resolve(seeOther(users)), 'signed-in')
  routes.post(
    exportPath,
    async ({ ctx, body }) => {
      // `page` is ignored: the export holds every filtered row (1.12.0).
      const form = usersFilterForm(body, lang)
      if (!form.ok) return usersView(ctx, lang, 422, 1, 'last', NO_FILTER, form.values, form.errors)
      const locked = await lockedOf(ctx)
      const found = await usersPage(ctx.db, form.filter, locked, null)
      const set = new Set(locked)
      const rows = found.rows.map((r) => userRowVM(r, lang, set))
      await audit(ctx, 'users_export', { fields: filterNames(form.filter) }).run()
      const day = tehranDate(toInstant(new Date(ctx.now * 1000)))
      return answer(200, csv(usersCsvRows(rows, lang)), {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="users-${day}.csv"`,
      })
    },
    'admin.export',
  )
  onlyMethods(routes, exportPath, true)
}

function registerAudit(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.audit(lang)
  routes.get(
    path,
    ({ ctx }) => auditView(ctx, lang, 200, 1, 'not_found', NO_AUDIT_FILTER, {}),
    'admin.audit',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const form = await auditFilterForm(ctx.db, body, lang)
      if (!form.ok)
        return auditView(ctx, lang, 422, 1, 'last', NO_AUDIT_FILTER, form.values, form.errors)
      return auditView(ctx, lang, 200, pageField(body), 'last', form.filter, form.values)
    },
    'admin.audit',
  )
  onlyMethods(routes, path, true)

  const pagePath = `${path}page/:n/`
  routes.get(
    pagePath,
    ({ ctx, params }) => {
      const n = pageOf(params.n)
      return n === null
        ? Promise.resolve(notFoundIn(ctx, lang))
        : auditView(ctx, lang, 200, n, 'not_found', NO_AUDIT_FILTER, {})
    },
    'admin.audit',
  )
  onlyMethods(routes, pagePath, false)
}

export function registerAdminReports(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerUsers(routes, lang)
    registerAudit(routes, lang)
  }
}
