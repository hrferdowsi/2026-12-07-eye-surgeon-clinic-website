// (cr-11-T88; R106, openapi Q15, BA-127 to BA-130) The look-up that suggests: a combobox over a
// form that works without it. It holds no sentence and stores nothing: the words are the page's
// (<template>, data-chosen) and the answer's. Focus never leaves the field while the list is open.
// Nothing is ever chosen for the reader: Tab chooses nothing, and Enter with no option marked
// sends the form's own search.
;(() => {
  const phone = matchMedia('(pointer: coarse) and (max-width: 47.99rem)')
  document.querySelectorAll('[data-combo]').forEach((root) => {
    const $ = (sel) => root.querySelector(sel)
    const input = $('.combo__box input')
    const { form, id } = input
    const [pop, spin, clear, live] = [
      '.combo__pop',
      '.combo__spin',
      '.combo__clear',
      '[data-live]',
    ].map($)
    const picked = $('[data-picked]')
    const picks = () => [...pop.querySelectorAll('[role="option"]')]
    // The empty list of the page: the one the field controls while no answer has one.
    const empty = pop.firstElementChild
    let at = -1
    let last = 0
    let pausedUntil = 0 // performance.now(), never the visitor's clock
    let asking, timer, saying

    input.setAttribute('role', 'combobox')
    input.setAttribute('aria-autocomplete', 'list')
    input.setAttribute('aria-expanded', 'false')
    input.setAttribute('aria-controls', `${id}-list`)

    // (bug cr-11-sit2-functional-3-02, MK-43) Who sees a new message follows whom it is for.
    const { to } = form.elements
    if (to)
      (to.onchange = () => {
        form.querySelector('.sees').lastChild.data = to.selectedOptions[0].dataset.sees
      })()

    // Once typing stops, never at each key.
    const say = (text) => {
      clearTimeout(saying)
      live.textContent = ''
      if (text)
        saying = setTimeout(
          () => (live.textContent = text),
          Math.max(0, last + 400 - performance.now()),
        )
    }
    const mark = (i) => {
      at = i
      picks().forEach((o, j) => o.setAttribute('aria-selected', String(j === i)))
      const o = picks()[i]
      if (o) {
        input.setAttribute('aria-activedescendant', o.id)
        o.scrollIntoView({ block: 'nearest' })
      } else input.removeAttribute('aria-activedescendant')
    }
    // The list is 21rem or 40% of the screen; on a phone it ends above the keyboard. It never shows
    // fewer than two options, unless the screen itself has no room for them (text at 200%, bug
    // cr-11-sit2-mobile-2-2): then the line under the list gives way, and the list ends on screen.
    const fit = () => {
      if (pop.hidden) return
      const { offsetTop, height } = visualViewport
      const list = $('[role="listbox"]')
      const { top, bottom } = list.getBoundingClientRect()
      const left = phone.matches ? offsetTop + height - top - 12 : height - 80
      const second = picks()[1]
      const two = second ? second.offsetTop + second.offsetHeight - list.offsetTop + 4 : 0
      pop.style.setProperty(
        '--combo-max',
        `max(${Math.min(two, left)}px, min(21rem, ${phone.matches ? `${left + bottom - pop.getBoundingClientRect().bottom}px` : '40vh'}))`,
      )
    }
    const open = (on) => {
      pop.hidden = !on
      input.setAttribute('aria-expanded', String(on && picks().length > 0))
      mark(-1)
      if (!on) return
      // On a phone the field goes to the top while the whole list makes the page long enough: two
      // suggestions then show over the keyboard (BA-129), and the room is measured from there.
      if (phone.matches) {
        pop.style.setProperty('--combo-max', 'none')
        input.scrollIntoView({ behavior: 'instant' })
      }
      fit()
    }
    const show = (piece) => {
      pop.replaceChildren(piece)
      if (!$('[role="listbox"]')) pop.append(empty)
      const list = $('[role="listbox"]')
      list.id = `${id}-list`
      picks().forEach((o, i) => (o.id = `${id}-o${i + 1}`))
      open(document.activeElement === input)
      say((pop.querySelector('[data-say]') || pop).textContent)
    }
    const own = (sel) => $(`template[${sel}]`).content.firstElementChild.cloneNode(true)

    // Two letters, four digits, or a whole email: with less the server has nothing to answer.
    const enough = () => {
      const q = input.value.trim()
      if (q.includes('@')) return /\S@\S+\.\S/.test(q)
      return /[^\d۰-۹٠-٩\s()+-]/.test(q)
        ? (q.match(/\p{L}/gu) || []).length > 1
        : (q.match(/[\d۰-۹٠-٩]/g) || []).length > 3
    }
    const stop = () => {
      clearTimeout(timer)
      if (asking) asking.abort()
      asking = null
      spin.hidden = true
    }
    const ask = async () => {
      const mine = (asking = new AbortController())
      const body = new URLSearchParams({ csrf: form.elements.csrf.value, q: input.value })
      if (root.dataset.place) body.set('place', root.dataset.place)
      // The page's own filters; in a merge, the record of the other field.
      for (const name of root.dataset.open ? ['role', 'archived'] : []) {
        const field = form.elements[name]
        if (field && (field.type !== 'checkbox' || field.checked)) body.set(name, field.value)
      }
      const other =
        root.dataset.place === 'merge' && form.querySelector('[data-picked] input:enabled')
      if (other) body.set('except', other.value)
      spin.hidden = false
      const wait = setTimeout(() => picks().length || show(own('data-wait')), 400)
      const late = setTimeout(() => mine.abort(), 3000)
      let piece = null
      try {
        const res = await fetch(root.dataset.combo, { method: 'POST', body, signal: mine.signal })
        const paused = res.status === 429
        if (!res.redirected && (paused || res.status === 200))
          piece = new DOMParser()
            .parseFromString(await res.text(), 'text/html')
            .querySelector('[data-suggest]')
        if (paused && asking === mine) pausedUntil = performance.now() + 60000
      } catch {
        // No connection, or no answer in three seconds.
      }
      clearTimeout(wait)
      clearTimeout(late)
      // An answer to an older text is dropped.
      if (asking !== mine) return
      stop()
      show(piece || own('data-failed'))
    }
    const typed = () => {
      stop()
      last = performance.now()
      say('')
      mark(-1)
      clear.hidden = !input.value
      if (!enough()) {
        pop.replaceChildren(empty)
        return open(false)
      }
      if (last < pausedUntil) return open(true)
      timer = setTimeout(ask, 250)
    }
    const press = (what) => form.requestSubmit($(`[data-do="${what}"]`))

    const choose = (o) => {
      if (o.dataset.act) return press(o.dataset.act)
      if (root.dataset.open)
        return location.assign(root.dataset.open.replace('*', encodeURIComponent(o.dataset.value)))
      const who = $('[data-who]')
      who.replaceChildren(...[...o.childNodes].map((n) => n.cloneNode(true)))
      who.querySelectorAll('mark').forEach((m) => m.replaceWith(m.textContent))
      const text = (sel) => who.querySelector(sel).textContent
      swap(o.dataset.value)
      say(
        root.dataset.chosen
          .replace('{name}', text('.combo__who'))
          .replace('{number}', text('.code')),
      )
      picked.querySelector('button').focus()
    }
    // The field or the person, one at a time; what is hidden is empty, so the form sends one.
    const swap = (value) => {
      stop()
      const hidden = picked.querySelector('input')
      hidden.value = value
      hidden.disabled = !value
      picked.hidden = !value
      $('[data-field]').hidden = !!value
      input.value = ''
      root.querySelectorAll('.combo__rows, .error').forEach((x) => x.remove())
      input.removeAttribute('aria-invalid')
      input.setAttribute('aria-describedby', `${id}-h`)
      typed()
    }

    input.addEventListener('input', typed)
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return
      const { key } = e
      const n = picks().length
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        e.preventDefault()
        if (!enough()) return
        if (pop.hidden) {
          if (!n) return void typed()
          open(true)
        }
        if (n) mark(key === 'ArrowDown' ? (at + 1) % n : (at < 1 ? n : at) - 1)
      } else if (key === 'Enter') {
        e.preventDefault()
        if (at < 0) form.requestSubmit($('[data-find]'))
        else choose(picks()[at])
      } else if (key === 'Escape' && !pop.hidden) {
        e.preventDefault()
        stop()
        open(false)
      }
    })
    // A press in the list keeps the focus in the field; a drag that scrolls it is not a click.
    pop.addEventListener('mousedown', (e) => e.preventDefault())
    pop.addEventListener('click', (e) => {
      const o = e.target.closest('[role="option"]')
      if (o) choose(o)
    })
    input.addEventListener('blur', () => {
      stop()
      open(false)
    })
    clear.addEventListener('click', () => {
      input.value = ''
      typed()
      input.focus()
    })
    // Every browser with requestSubmit, which this script needs anyway, has it.
    visualViewport.addEventListener('resize', fit)
    if (picked)
      picked.querySelector('button').addEventListener('click', (e) => {
        // `press('continue')` is the same button, sent to the server, which keeps the typed name.
        if (picked.hidden) return
        e.preventDefault()
        swap('')
        input.focus()
      })
    clear.hidden = !input.value
  })
})()
