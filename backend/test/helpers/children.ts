// Child processes for the tests that need a second connection in another thread of control.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const helper = (name: string): string => fileURLToPath(new URL(`./${name}`, import.meta.url))

export interface Child {
  proc: ChildProcessWithoutNullStreams
  /** Resolves with the next line the child writes to stdout. */
  line(): Promise<string>
  exit: Promise<number | null>
  stderr(): string
}

export function child(script: string, args: string[], env: NodeJS.ProcessEnv = {}): Child {
  const proc = spawn(process.execPath, [helper(script), ...args], {
    env: { ...process.env, ...env },
  })
  const lines: string[] = []
  const waiting: ((line: string) => void)[] = []
  createInterface({ input: proc.stdout }).on('line', (l) => {
    const next = waiting.shift()
    if (next) next(l)
    else lines.push(l)
  })
  let err = ''
  proc.stderr.on('data', (d: Buffer) => {
    err += d.toString()
  })
  const exit = new Promise<number | null>((resolve) => {
    proc.on('exit', (code) => {
      resolve(code)
    })
  })
  return {
    proc,
    line: () => {
      const ready = lines.shift()
      if (ready !== undefined) return Promise.resolve(ready)
      return new Promise((resolve, reject) => {
        waiting.push(resolve)
        void exit.then(() => {
          reject(new Error(`child ${script} exited: ${err}`))
        })
      })
    },
    exit,
    stderr: () => err,
  }
}

export interface Ran {
  code: number | null
  out: string
  err: string
}

/** Runs a compiled command to its end, with `input` piped to its standard input. */
export function runCommand(
  script: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  input = '',
): Promise<Ran> {
  const proc = spawn(process.execPath, [helper(script), ...args], {
    env: { ...process.env, ...env },
  })
  let out = ''
  let err = ''
  proc.stdout.on('data', (d: Buffer) => {
    out += d.toString()
  })
  proc.stderr.on('data', (d: Buffer) => {
    err += d.toString()
  })
  proc.stdin.end(input)
  return new Promise((resolve) => {
    proc.on('close', (code) => {
      resolve({ code, out, err })
    })
  })
}
