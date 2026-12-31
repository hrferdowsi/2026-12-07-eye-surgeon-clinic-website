// (cr-8-T7) The account pages' script (design F10): optional and deferred; every form posts and
// works without it. It holds no sentence: the words are the page's (data-sending, data-copied,
// <template>). It shows the "show the password" tick (3.3.8), "copy" and "print the
// sign-in slip"; renames the button while a form is sent and refuses a second press; keeps an
// offline send on the page with A11; and on a refused form puts focus on its summary or first
// field in error, unless the reader has already moved it.
;(() => {
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  $$('[data-show-wrap]').forEach((wrap) => {
    const box = wrap.querySelector('input')
    const ids = box.dataset.show.split(' ')
    box.checked = false
    box.addEventListener('change', () =>
      ids.forEach((id) => {
        const input = document.getElementById(id)
        if (input) input.type = box.checked ? 'text' : 'password'
      }),
    )
    wrap.hidden = false
  })
  // (cr-11-T121, BA-151) Taking away the tick of a remembered number: the field empties, the server
  // forgets the number, and the page says so once it has. Focus stays on the tick.
  $$('[data-forget]').forEach((say) => {
    const box = say.parentElement.querySelector('input')
    const forget = () => {
      if (box.checked) return
      box.removeEventListener('change', forget)
      document.getElementById(say.dataset.forget).value = ''
      fetch('/preferences/', { method: 'POST', body: new URLSearchParams({ number: 'off' }) }).then(
        (res) => res.ok && say.append(say.querySelector('template').content.cloneNode(true)),
        () => {
          // Not sent: the form does the same when it is sent without the tick.
        },
      )
    }
    box.addEventListener('change', forget)
  })
  $$('[data-copy]').forEach((b) => {
    if (!navigator.clipboard) return
    b.hidden = false
    b.addEventListener('click', () =>
      navigator.clipboard.writeText(b.dataset.copy).then(() => {
        const out = document.querySelector('[data-copy-status]')
        if (out) out.textContent = b.dataset.copied
      }),
    )
  })
  $$('[data-print]').forEach((b) => {
    b.hidden = false
    b.addEventListener('click', () => print())
  })

  // (cr-11-T28, DS-110) A rule's tick comes on as it is met. The page cannot know the server's list
  // of common passwords, so its line is met when nothing the page can see is against it.
  const digit = (c) => ((c.codePointAt(0) - (/[۰-۹]/.test(c) ? 1776 : 1632)) % 10) + ''
  $$('.rules').forEach((list) => {
    const input = document.getElementById(list.dataset.for)
    const check = () => {
      const chars = [...input.value]
      const v = input.value.toLowerCase().replace(/[۰-۹٠-٩]/g, digit)
      const step = (a, b) => b.codePointAt(0) - a.codePointAt(0)
      const run =
        chars.length > 2 &&
        [...v].every((c, i, all) => i < 2 || step(all[i - 1], c) === step(all[0], all[1]))
      const met = {
        length: (li) => chars.length >= +li.dataset.min && chars.length <= 128,
        space: () => !/\s/.test(v),
        personal: (li) =>
          !li.dataset.own.split(/[^\p{L}\p{M}\d]+/u).some((w) => w.length > 2 && v.includes(w)),
        common: () => !run && !/passw|qwert|12345|11111/.test(v),
      }
      $$('li', list).forEach((li) => {
        const ok = v !== '' && met[li.dataset.rule](li)
        li.classList.toggle('ok', ok)
        li.querySelector('[data-met]').hidden = !ok
      })
    }
    input.addEventListener('input', check)
    check()
  })

  const restore = []
  $$('form[data-account]').forEach((form) =>
    form.addEventListener('submit', (e) => {
      $$('[data-js-notice]', form).forEach((n) => n.remove())
      if (form.dataset.busy) return void e.preventDefault()
      if (!navigator.onLine) {
        e.preventDefault()
        // (cr-9-T4, bug cr-8-audience-2-p1-4) a patient page holds one P11 template for all
        // its forms
        const t =
          form.querySelector('template[data-notice=offline]') ||
          document.querySelector('template[data-notice=offline]')
        if (!t) return
        const n = t.content.firstElementChild.cloneNode(true)
        n.setAttribute('data-js-notice', '')
        n.tabIndex = -1
        form.prepend(n)
        // (bug cr-11-sit10-accessibility-2-1) WebKit may leave it above the window after a press.
        n.focus({ preventScroll: true })
        return void n.scrollIntoView({ block: 'nearest' })
      }
      form.dataset.busy = '1'
      // Passwords leave as passwords, whatever the tick says.
      $$('[data-show]', form).forEach((box) => {
        if (box.checked) box.click()
      })
      const b = form.querySelector('button[type=submit][data-sending]')
      if (!b) return
      const kids = [...b.childNodes]
      b.textContent = b.dataset.sending
      b.setAttribute('aria-disabled', 'true')
      restore.push(() => {
        b.replaceChildren(...kids)
        b.removeAttribute('aria-disabled')
        delete form.dataset.busy
      })
    }),
  )
  // Back to this page from the next one (back-forward cache): ready to send again.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return
    restore.splice(0).forEach((f) => f())
    // (bug cr-11-sit6-functional-3-02; R25 (f), BA-164) And with no time chosen: the buttons, and
    // the selects for several people.
    $$('[name=slot]').forEach((el) => {
      el.checked = false
      el.selectedIndex = 0
    })
  })

  // (cr-9-T4, bug cr-8-audience-2-p1-6; DS-66) The patient's time step one week at a time, as
  // on the public booking page, with `hidden`, so what is hidden leaves the tab order. The week
  // shown is the one holding the chosen time, else the reader's place, else the first.
  // (cr-11-T56, BA-150, DS-162) The list of weeks stands in the heading row of the week on screen.
  $$('form[data-weeks]').forEach((form) => {
    const weeks = $$('[data-week]', form)
    const far = form.querySelector('.weeks')
    if (!far) return
    // (bug cr-9-accessibility-3) The time chosen in a hidden week stands outside the group, as in forms.js.
    let aside
    const show = (week) => {
      weeks.forEach((w) => (w.hidden = w !== week))
      if (aside) aside.type = 'radio'
      aside = form.querySelector('input[name=slot]:checked')
      if (aside && !week.contains(aside)) aside.type = 'checkbox'
      const head = week.querySelector('.week-head')
      if (far.parentNode !== head) head.append(far)
      $$('.weeks__wk', far).forEach((h, i) => {
        if (weeks[i] === week) h.setAttribute('aria-current', 'true')
        else h.removeAttribute('aria-current')
      })
    }
    const at = (el) => el && el.closest('[data-week]')
    const inside = form.contains(document.activeElement)
    // A list the reader has opened stays where it is.
    if (!(inside && far.open))
      show(
        at(form.querySelector('input[name=slot]:checked')) ||
          at(inside ? document.activeElement : null) ||
          weeks[0],
      )
    form.addEventListener('click', (e) => {
      const a = e.target.closest('a')
      if (!a) return
      const step = { next: 1, prev: -1 }[a.dataset.pager]
      const week = far.contains(a)
        ? weeks.find((w) => `#${w.id}-h` === a.hash)
        : step && weeks[weeks.indexOf(at(a)) + step]
      if (!week) return
      e.preventDefault()
      far.open = false
      show(week)
      // (cr-9-T8, bug cr-9-accessibility-1; WCAG 2.1.1) with no time chosen Chromium keeps the
      // last time that had focus as the group's Tab stop, so a hidden one would leave the shown
      // week with none: a time of the shown week takes its place, then focus goes to the heading
      week.querySelector('input[name=slot]')?.focus()
      week.querySelector('h2').focus()
    })
    form.addEventListener('change', (e) => {
      if (aside && e.target.name === 'slot') aside.checked = aside === e.target
    })
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !far.open || !far.contains(e.target)) return
      far.open = false
      far.querySelector('summary').focus()
    })
  })

  const active = document.activeElement
  if (active && active !== document.body) return
  // (cr-9-T4, DS-88) A field the page names first (the first choice of a group in error) comes
  // before the summary.
  const target =
    document.querySelector('[data-focus="field"]') ||
    document.querySelector('[data-focus], [aria-invalid=true]')
  if (target) target.focus()
})()
