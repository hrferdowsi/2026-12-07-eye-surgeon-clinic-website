// Reads answers from standard input without echoing them (a password is typed at a prompt, never
// given as an argument: R30). Questions go to standard error. Piped input is read line by line.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

export interface HiddenPrompt {
  /** The next line typed, or null when the input has ended. */
  ask(question: string): Promise<string | null>
  close(): void
}

export function hiddenPrompt(): HiddenPrompt {
  let muted = false
  // readline echoes what is typed through its output; muted, nothing reaches the terminal.
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (!muted) process.stderr.write(chunk)
      done()
    },
  })
  const tty = process.stdin.isTTY
  const rl = createInterface({ input: process.stdin, output, terminal: tty })
  const lines = rl[Symbol.asyncIterator]()
  return {
    async ask(question) {
      process.stderr.write(question)
      muted = true
      const next = await lines.next()
      muted = false
      if (tty) process.stderr.write('\n')
      return next.done === true ? null : next.value
    },
    close() {
      rl.close()
    },
  }
}
