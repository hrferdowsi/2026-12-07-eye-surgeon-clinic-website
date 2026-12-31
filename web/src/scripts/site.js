// Progressive enhancement only, deferred. The pages are complete and usable without this file.
;(() => {
  // Booking: say the chosen time in the summary bar.
  const out = document.querySelector('[data-chosen]')
  if (out instanceof HTMLElement) {
    // (bug cr-11-sit6-functional-3-02; R25 (f), BA-164, DS-107) A page the browser kept whole
    // (back-forward cache) is after Back as it first opens: no time chosen, and "change the time"
    // leads to the times. One that was sent is asked for anew: its one-time value is spent.
    const first = out.textContent
    if (
      performance.getEntriesByType('navigation')[0]?.type === 'back_forward' &&
      document.activeElement === document.body
    )
      out.dataset.back = ''
    addEventListener('pageshow', (e) => {
      const form = document.querySelector('form[data-form-region=booking]')
      if (!e.persisted || !form) return
      if (form.dataset.busy) return void location.reload()
      const c = form.querySelector('[name=slot]:checked')
      if (!c) return
      c.checked = false
      out.textContent = first
      form.querySelector('[data-change]')?.click()
    })
    // (DS-200, bug cr-11-sit9-accessibility-3-2) The bar is pinned from now on, and a time the
    // keyboard reaches is brought clear of it: WebKit does not scroll for the arrow keys. Not on the
    // focus of a press, which would move the time from under the finger.
    document.documentElement.dataset.pin = ''
    const clear = (t) => t.scrollIntoView({ block: 'nearest' })
    document.addEventListener('focusin', (e) => {
      if (e.target.name === 'slot' && e.target.matches(':focus-visible')) clear(e.target)
    })
    document.addEventListener('change', (e) => {
      const t = e.target
      if (!(t instanceof HTMLInputElement) || t.name !== 'slot' || !t.checked) return
      clear(t)
      const b = document.createElement('b')
      b.className = 'swap'
      b.textContent = t.dataset.say ?? ''
      out.replaceChildren(out.dataset.chosen ?? '', b)
    })
  }
  // (cr-4-4, DS-35; cr-10-1, DS-94) The header's two panels, the languages and the menu. Without
  // this script they open, and a tap outside closes them (their buttons' own pseudo-element). With
  // it: Escape closes the open one and puts focus on its button; one closes when focus leaves it,
  // when one of its links is followed and when the other opens (`name` does that in newer
  // browsers); Shift+Tab before the menu's first link closes the menu.
  const panels = [...document.querySelectorAll('details.lang, details.menu')]
  for (const panel of panels) {
    const button = panel.querySelector('summary')
    const close = () => {
      panel.open = false
    }
    panel.addEventListener('toggle', () => {
      if (panel.open) for (const other of panels) if (other !== panel) other.open = false
    })
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !panel.open) return
      close()
      button.focus()
    })
    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && e.shiftKey && e.target === panel.querySelector('nav a')) close()
    })
    panel.addEventListener('focusout', (e) => {
      if (e.relatedTarget instanceof Node && !panel.contains(e.relatedTarget)) close()
    })
    panel.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('a')) close()
    })
  }
  // (cr-11-T121; R1b, BA-137, DS-174; openapi.yaml Q19) A language followed in the panel is sent to
  // the server, which keeps it in the preference cookie; the link opens at once, whatever becomes
  // of the request. The panel's line says so, now that it is true. Closing the note chooses
  // nothing. Either ends the note for good on this device; the browser stores nothing else.
  const root = document.documentElement
  const send = (lang) =>
    fetch('/preferences/', {
      method: 'POST',
      body: new URLSearchParams({ lang }),
      keepalive: true,
    }).catch(() => {
      // not sent: the choice is not remembered
    })
  const noted = () => {
    root.classList.remove('autolang')
    try {
      localStorage.setItem('langNote', '1')
    } catch {
      // storage refused
    }
  }
  const line = document.querySelector('.lang__keep')
  if (line) line.hidden = false
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest('.lang a[hreflang]') : null
    if (!(link instanceof HTMLAnchorElement)) return
    noted()
    send(link.hreflang)
  })
  const note = document.getElementById('langnote')
  note?.querySelector('button')?.addEventListener('click', () => {
    noted()
    document.querySelector('.lang > summary')?.focus()
  })
  // What earlier releases stored: a choice still good is sent once, and both are deleted.
  try {
    const old = localStorage.getItem('lang')
    localStorage.removeItem('lang')
    sessionStorage.removeItem('autoLang')
    const { code, until } = JSON.parse(old ?? '{}')
    if (/^(fa|en|ar|tg)$/.test(code) && until > Date.now()) send(code)
  } catch {
    // storage refused, or nothing that can be read
  }
  // (cr-4-T8, D25) The service worker for repeat visits, after load so it is never on the first
  // load's path. The first page was loaded without it: name that page and its files once, so a
  // second visit works offline too.
  if ('serviceWorker' in navigator)
    addEventListener('load', () => {
      const first = !navigator.serviceWorker.controller
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          if (!reg.active) return
          // (cr-11-T25, D53) After a booking the office page is kept for the way there.
          const office = document.querySelector('a[data-keep]')
          if (office) reg.active.postMessage({ opened: [office.href] })
          if (!first) return
          const opened = performance
            .getEntriesByType('resource')
            .map((r) => r.name)
            .filter((u) => u.startsWith(`${location.origin}/assets/`))
          reg.active.postMessage({ opened: [location.href, ...opened] })
        })
        .catch(() => {
          // no worker: every visit is as before
        })
    })
})()
