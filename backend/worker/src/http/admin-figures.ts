// The admin's figures page (cr-8-T39 part 2; R85, R97; BA-77, BA-88; DS-81; openapi.yaml
// /{plang}/staff/admin/figures/). Admin only (`admin.figures`, P8). The GET shows the current
// Tehran (Jalali) month for all doctors; the POST a chosen period of at most 366 days and,
// optionally, one doctor. Satisfaction totals and comments are shown here only (R96).
import {
  portalPaths,
  toInstant,
  type AdminFiguresVM,
  type CoreLang,
  type FieldError,
  type FormValues,
  type HeardFrom,
  type PayMethod,
  type Satisfaction,
} from '@clinic/shared/core'
import { windowAt } from '@clinic/backend/pure'
import { doctors, type DoctorRow } from '../db/index.js'
import { doctorRef } from '../diary/doctors.js'
import {
  currentMonth,
  figuresForm,
  figuresOf,
  periodFields,
  type FiguresPeriod,
} from '../reports/figures.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { LANGS, sessionOf } from './portal-staff.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

const METHODS: PayMethod[] = ['cash', 'card_machine', 'card_to_card', 'other']
const ANSWERS: Satisfaction[] = ['good', 'could_be_better', 'poor']

async function figuresPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  period: FiguresPeriod,
  list: DoctorRow[],
  form: { filter: FormValues; errors: FieldError[] } = {
    filter: periodFields(period, lang),
    errors: [],
  },
): Promise<Response> {
  const [chrome, f] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    figuresOf(ctx.db, period),
  ])
  const refs = new Map(list.map((d) => [d.id, doctorRef(ctx.config, d, lang)]))
  const ref = (id: number) => refs.get(id) ?? { id, name: '', role: 'doctor' as const, title: null }
  const vm: AdminFiguresVM = {
    chrome,
    filter: form.filter,
    errors: form.errors,
    from: period.from,
    to: period.to,
    doctor: period.doctor === null ? null : ref(period.doctor),
    doctors: list.map((d) => ref(d.id)),
    byStatus: f.byStatus.map((s) => ({
      doctor: ref(s.doctor_id),
      booked: s.booked,
      seen: s.seen,
      noShow: s.no_show,
      cancelled: s.cancelled,
    })),
    newPatients: f.newPatients,
    paymentsByDay: f.paymentsByDay,
    paymentsByMethod: Object.fromEntries(
      METHODS.map((m) => [m, f.paymentsByMethod.find((r) => r.method === m)?.total ?? 0]),
    ) as Record<PayMethod, number>,
    free: f.free,
    adjusted: f.adjusted,
    success: {
      seenSurgical: f.seenSurgical,
      seenRoutine: f.seenRoutine,
      reachedRecommended: f.reachedRecommended,
      reachedBooked: f.reachedBooked,
      bookedBySource: f.bookedBySource.map((s) => ({
        source: s.source as HeardFrom | 'none',
        referrer: s.referrer,
        count: s.count,
      })),
      followUpsDue: f.followUpsDue,
      followUpsBooked: f.followUpsBooked,
      satisfaction: Object.fromEntries(
        ANSWERS.map((a) => [a, f.satisfaction.find((r) => r.answer === a)?.n ?? 0]),
      ) as Record<Satisfaction, number>,
      comments: f.comments.map((c) => ({
        at: toInstant(new Date(c.at * 1000)),
        doctor: ref(c.doctor_id),
        answer: c.answer as Satisfaction,
        comment: c.comment,
      })),
      minutesArrivedToExam: f.minutesArrivedToExam,
    },
  }
  return portalPage(status, portalRenderer(ctx).admin.figures(vm))
}

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.figures(lang)
  const month = (ctx: Ctx) => currentMonth(windowAt(ctx.config, ctx.now).today)
  routes.get(
    path,
    async ({ ctx }) => figuresPage(ctx, lang, 200, month(ctx), await doctors(ctx.db)),
    'admin.figures',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const list = await doctors(ctx.db)
      const form = figuresForm(
        body,
        lang,
        list.map((d) => d.id),
      )
      // 422 (`from` or `to`; 1.17.0, change request figures-form): the current month's figures
      // with the fields as sent and their errors, as on the audit filter.
      if (!form.ok) {
        const refused = { filter: form.values, errors: form.errors }
        return figuresPage(ctx, lang, 422, month(ctx), list, refused)
      }
      return figuresPage(ctx, lang, 200, form.period, list)
    },
    'admin.figures',
  )
  onlyMethods(routes, path, true)
}

export function registerAdminFigures(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
