// cr-7-T2: the client subject on the Worker (standards 11.1 and 13f), the cases of
// backend/test/limits.test.ts that do not depend on a trusted proxy, plus CF-Connecting-IP and
// DEV_CLIENT_HEADER.
import { PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { hmacKey } from '../src/bytes.js'
import {
  clientAddress,
  clientKeyOf,
  clientSubject,
  ipv6Groups,
  phoneSubject,
} from '../src/client.js'

const key = (fill: number) => hmacKey(new Uint8Array(32).fill(fill))

describe('cr-7-T2: client addresses and subjects', () => {
  it('shares one subject inside an IPv6 /64 and separates the next /64; IPv4-mapped is IPv4', async () => {
    const k = await key(7)
    const one = await clientSubject(k, '2001:db8:1:2::1')
    expect(await clientSubject(k, '2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe(one)
    expect(await clientSubject(k, '2001:0db8:0001:0002:0:0:0:9')).toBe(one)
    expect(await clientSubject(k, '2001:db8:1:3::1')).not.toBe(one)
    expect(await clientSubject(k, '::ffff:198.51.100.1')).toBe(
      await clientSubject(k, '198.51.100.1'),
    )
    expect(await clientSubject(k, '198.51.100.1')).not.toBe(await clientSubject(k, '198.51.100.2'))
  })

  it('reads IPv4 and IPv6 without node:net, and refuses what is not an address', () => {
    expect(clientKeyOf('198.51.100.1')).toBe('4:198.51.100.1')
    expect(clientKeyOf('2001:db8::1')).toBe('6:2001:db8:0:0')
    expect(clientKeyOf('::1')).toBe('6:0:0:0:0')
    expect(clientKeyOf('fe80::1%eth0')).toBe('6:fe80:0:0:0')
    expect(ipv6Groups('::ffff:1.2.3.4')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x0102, 0x0304])
    for (const bad of [
      '',
      'x',
      '256.1.1.1',
      '1.2.3',
      '01.2.3.4',
      '1::2::3',
      '1:2:3:4:5:6:7',
      'g::1',
    ])
      expect(clientKeyOf(bad), bad).toBeNull()
  })

  it('an unreadable address is one shared client', async () => {
    const k = await key(7)
    expect(await clientSubject(k, '')).toBe(await clientSubject(k, 'garbage'))
  })

  it('changing the key changes every subject, client and phone alike', async () => {
    const a = await key(7)
    const b = await key(8)
    expect(await clientSubject(a, '198.51.100.1')).not.toBe(await clientSubject(b, '198.51.100.1'))
    expect(await phoneSubject(a, PHONES.mobile)).not.toBe(await phoneSubject(b, PHONES.mobile))
    expect(await phoneSubject(a, PHONES.mobile)).not.toBe(await clientSubject(a, PHONES.mobile))
  })

  it('the address is CF-Connecting-IP; DEV_CLIENT_HEADER, when given, names the right-most entry', () => {
    const headers = new Headers({
      'cf-connecting-ip': '203.0.113.9',
      'x-forwarded-for': '1.2.3.4, 198.51.100.7',
    })
    expect(clientAddress(headers, null)).toBe('203.0.113.9')
    expect(clientAddress(headers, 'x-forwarded-for')).toBe('198.51.100.7')
    // A malformed entry falls back to CF-Connecting-IP.
    const bad = new Headers({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': 'nope' })
    expect(clientAddress(bad, 'x-forwarded-for')).toBe('203.0.113.9')
    expect(clientAddress(new Headers(), null)).toBe('')
  })
})
