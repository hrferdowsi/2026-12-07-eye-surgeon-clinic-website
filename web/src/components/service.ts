// (cr-11-T148; openapi Q20) Whether a service is on for this page's language and place. Only "on" is
// on: a service that is off and one whose state cannot be read (`unknown`) are both not offered. A
// page drawn without its switches is one that had none to read.
import type { SwitchesVM } from '@clinic/shared/core'

export const serviceOn = (
  ctx: { switches?: SwitchesVM | undefined },
  service: keyof SwitchesVM,
): boolean => ctx.switches === undefined || ctx.switches[service] === 'on'
