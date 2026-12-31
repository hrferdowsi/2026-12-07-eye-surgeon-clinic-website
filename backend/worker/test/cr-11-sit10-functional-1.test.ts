// Bug cr-11-sit10-functional-1 (P15, BA-111): the acting page lists 50 logins at most and says
// when more match. Test data only.
import { describe, expect, it } from 'vitest'
import { portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>

interface Model {
  users: { id: number }[]
  more?: boolean
}
const drawn = (t: Signed) => t.calls.at(-1)?.vm as Model

/** `n` patient logins numbered from `from`. */
async function logins(t: Signed, from: number, n: number) {
  await t.db.batch(
    Array.from({ length: n }, (_, i) =>
      t.db
        .prepare(
          `INSERT INTO login (sign_in, password_hash, created_at, role) VALUES (?1, 'x', 1, 'patient')`,
        )
        .bind(String(from + i)),
    ),
  )
}

describe('cr-11-sit10-functional-1: the acting page says when more than 50 match', () => {
  it.each(['', '/en'])('%s: by role and by text', async (prefix) => {
    const t = await portalAs(d1(), 'admin')
    const act = (q: string) => t.post(`${prefix}/staff/admin/act/`, { q, role: 'patient' })

    await logins(t, 2_200_000, 50)
    for (const q of ['', '2200']) {
      expect((await act(q)).statusCode).toBe(200)
      expect(drawn(t).users).toHaveLength(50)
      expect(drawn(t).more).toBeUndefined()
    }

    await logins(t, 2_200_050, 1)
    for (const q of ['', '2200']) {
      await act(q)
      expect(drawn(t).users).toHaveLength(50)
      expect(drawn(t).more).toBe(true)
    }
  })
})
