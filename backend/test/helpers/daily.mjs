// Schedules the daily job and does nothing else: the process must still end by itself, because
// both timers are unreferenced (standards section 11 item 3).
import { everyDay } from '../../dist/index.js'

everyDay(
  () => undefined,
  () => undefined,
)
process.stdout.write('scheduled\n')
