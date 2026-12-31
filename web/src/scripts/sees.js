// (bugs cr-11-sit2-functional-3-02, cr-11-sit5-functional-3-03; MK-43) Who sees a new message
// follows whom it is for: each choice carries its line. For the page of a new message to a
// colleague and the same form on a record. Without script the line names both kinds.
;(() => {
  const to = document.querySelector('[data-sees]').parentElement
  to.onchange = () => {
    to.form.querySelector('.sees').lastChild.data = to.selectedOptions[0].dataset.sees
  }
  to.onchange()
})()
