// The plain test page (W1): the document shell with one heading and one paragraph. It proves the
// chain (shell, stylesheet, font, policy, compression) and gives the shell's own weight. Written
// only into test builds, never into a production build.
import type { Lang } from '@clinic/shared'
import type { ReactElement } from 'react'
import { dict } from '../i18n/index.js'

export function TestPage({ lang }: { lang: Lang }): ReactElement {
  const t = dict(lang)
  return (
    <main id="main" className="wrap stack">
      <h1>{t.testPage.heading}</h1>
      <p>{t.testPage.text}</p>
    </main>
  )
}
