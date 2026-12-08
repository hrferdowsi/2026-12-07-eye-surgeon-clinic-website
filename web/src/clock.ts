// The one place web/ reads the clock (standards section 6): the build stamps the manifest with it.
// FAKE_NOW fixes it for tests and screenshots.
export function now(): Date {
  const fake = process.env.FAKE_NOW
  if (fake !== undefined && fake !== '') {
    const date = new Date(fake)
    if (Number.isNaN(date.getTime())) throw new Error(`FAKE_NOW: not an ISO instant: ${fake}`)
    return date
  }
  return new Date()
}
