// Progressive enhancement only, deferred. The pages are complete and usable without this file.
;(() => {
  // Motion 14: mark an element once it is half in view, for the plucked strings.
  const els = document.querySelectorAll('[data-in]')
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('in')
            io.unobserve(e.target)
          }
        }
      },
      { threshold: 0.6 },
    )
    els.forEach((el) => {
      io.observe(el)
    })
  } else
    els.forEach((el) => {
      el.classList.add('in')
    })
  // Booking: say the chosen time in the summary bar.
  const out = document.querySelector('[data-chosen]')
  if (out instanceof HTMLElement)
    document.addEventListener('change', (e) => {
      const t = e.target
      if (!(t instanceof HTMLInputElement) || t.name !== 'slot' || !t.checked) return
      const b = document.createElement('b')
      b.className = 'swap'
      b.textContent = t.dataset.say ?? ''
      out.replaceChildren(out.dataset.chosen ?? '', b)
    })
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
  // (cr-4-T7, BA-28, DS-33) Following a language in the panel, or closing the note (which keeps
  // the page's language), remembers that language for 365 days (until cr-11-T121 sends it to the
  // server) and ends the note for good on this device (cr-11-T118).
  const root = document.documentElement
  const remember = (code) => {
    root.classList.remove('autolang')
    try {
      localStorage.setItem('langNote', '1')
      localStorage.setItem('lang', JSON.stringify({ code, until: Date.now() + 365 * 864e5 }))
    } catch {
      // storage refused: the choice is not remembered; the link still works
    }
  }
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest('.lang a[hreflang]') : null
    if (link instanceof HTMLAnchorElement) remember(link.hreflang)
  })
  const note = document.getElementById('langnote')
  note?.querySelector('button')?.addEventListener('click', () => {
    remember(root.lang)
    document.querySelector('.lang > summary')?.focus()
  })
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
