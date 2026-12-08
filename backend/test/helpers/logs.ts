// The captured log as text to search, without the fields pino adds on its own. `time` (epoch
// milliseconds), `pid` and `hostname` can hold any digits, so a search for a patient value in
// them would fail by chance (standards section 8: tests are deterministic).
export function logText(logs: readonly string[]): string {
  return logs
    .flatMap((chunk) => chunk.split('\n'))
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const parsed: unknown = JSON.parse(line)
      if (typeof parsed !== 'object' || parsed === null) return line
      const rest: Record<string, unknown> = { ...parsed }
      delete rest.time
      delete rest.pid
      delete rest.hostname
      return JSON.stringify(rest)
    })
    .join('\n')
}
