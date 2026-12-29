// (cr-11-T135) Where the time of the web build goes, from a CPU profile of web/dist/build/cli.js
// (`node --cpu-prof`). It changes nothing in web/: it reads the names of the calls.
const ZLIB = /^(brotliCompressSync|gzipSync|zlibBufferSync|processChunkSync)$/

/** The part a stack of calls belongs to, the innermost call first. */
export function partOf(stack) {
  const has = (name, file) =>
    stack.some((f) => f.functionName === name && (!file || f.url.endsWith(file)))
  if (stack[0]?.functionName === '(idle)') return 'waiting'
  if (has('brotliSize')) return 'weighing'
  if (has('write', 'assets.js') && stack.some((f) => ZLIB.test(f.functionName))) return 'copies'
  if (has('renderDocument') || has('renderToStringImpl')) return 'rendering'
  return 'other'
}

/** Seconds of the main thread by part, from a parsed .cpuprofile. */
export function buildCost(profile) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const parent = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])))
  const parts = new Map()
  const cost = { weighing: 0, copies: 0, rendering: 0, waiting: 0, other: 0 }
  profile.samples.forEach((id, i) => {
    let part = parts.get(id)
    if (part === undefined) {
      const stack = []
      for (let at = id; at !== undefined; at = parent.get(at)) stack.push(nodes.get(at).callFrame)
      parts.set(id, (part = partOf(stack)))
    }
    cost[part] += Math.max(0, profile.timeDeltas[i] ?? 0) / 1e6
  })
  return cost
}

export function printBuildCost(cost, { pages, statePages }, log = console.log) {
  const s = (n) => `${n.toFixed(1)} s`
  const states = pages > 0 ? (cost.rendering * statePages) / pages : 0
  log('The build on this machine, main thread, by CPU profile:')
  log(`  compressing pages to weigh them (brotli 11)     ${s(cost.weighing)}`)
  log(`  writing .br and .gz copies, never uploaded      ${s(cost.copies)}`)
  log(
    `  rendering pages                                 ${s(cost.rendering)}, about ${s(states)} of it for the ${statePages} state pages`,
  )
  log(`  waiting (images in other threads, the disk)     ${s(cost.waiting)}`)
  log(`  the rest                                        ${s(cost.other)}`)
}
