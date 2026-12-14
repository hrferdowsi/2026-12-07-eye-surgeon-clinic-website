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
  // (cr-4-4, DS-35) The menu. Without this script it opens, and a tap outside closes it (the
  // scrim is its button's own pseudo-element). With it: Escape closes it and puts focus on the
  // button; it closes when focus leaves it (Tab past the last link, Shift+Tab before the first)
  // and when one of its links is followed.
  const menu = document.querySelector('header details.menu')
  const button = menu?.querySelector('summary')
  if (menu instanceof HTMLDetailsElement && button instanceof HTMLElement) {
    const close = () => {
      menu.open = false
    }
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !menu.open) return
      close()
      button.focus()
    })
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && e.shiftKey && e.target === menu.querySelector('nav a')) close()
    })
    menu.addEventListener('focusout', (e) => {
      if (e.relatedTarget instanceof Node && !menu.contains(e.relatedTarget)) close()
    })
    menu.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('nav a')) close()
    })
  }
})()
