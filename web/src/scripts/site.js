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
})()
