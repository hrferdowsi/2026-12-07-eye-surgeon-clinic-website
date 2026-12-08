// The weekly counts (openapi.yaml /staff/week/ and /staff/week/{date}/; R35).
import { paths, type TehranDate } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { nowSeconds } from '../clock.js'
import { staffWeek, windowAt } from '../diary/index.js'
import type { RouteDeps } from './forms.js'
import { dateOf, type StaffKit } from './staff-kit.js'

type DateRequest = FastifyRequest<{ Params: { date: string } }>

export function registerStaffWeek(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const week = (request: FastifyRequest, reply: FastifyReply, date: TehranDate) => {
    const counts = staffWeek(deps.db, deps.config, deps.clock, date)
    if (counts === null) return kit.notFound(reply)
    return kit.page(
      reply,
      200,
      deps.renderer.staff.week({ chrome: kit.chrome(request), ...counts }),
    )
  }

  app.get(paths.staff.week(), async (request, reply) =>
    week(request, reply, windowAt(deps.config, nowSeconds(deps.clock)).today),
  )

  const weekPath = paths.staff.weekOf(':date')
  app.get(weekPath, async (request: DateRequest, reply) => {
    const date = dateOf(request.params.date)
    return date === null ? kit.notFound(reply) : week(request, reply, date)
  })
  kit.onlyMethods(weekPath, false)
}
