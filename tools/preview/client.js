// Preview only: build.mjs puts this first on every preview page. Nothing a visitor types may
// leave the browser. A form moves, by plain navigation, to the page its data-preview-next
// attribute names, and the site's own scripts never get to send it: they see no submit event
// and have no fetch.
;(() => {
  window.fetch = undefined
  document.addEventListener(
    'submit',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      const next = e.target.dataset.previewNext
      if (next) location.assign(next)
    },
    true,
  )
})()
