// (cr-11-T16, T17) What the name and phone fields do with script, on every page that has them: the
// public forms and sign-up. It listens on the document, so a form that forms.js puts in place of
// the old one needs nothing more than `clinic:swap`. Every form posts and works without it, and it
// holds no sentence: the page carries the phone field's in data attributes.
;(() => {
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

  // BA-92: the English spelling is not offered while the name is typed in Latin letters; one
  // already written stays on the page.
  const english = (form) =>
    $$('[data-english]', form).forEach((d) => {
      const typed = (sel) => $$(sel, form).some((i) => /\p{Script=Latin}/u.test(i.value))
      d.hidden = typed('[name=first], [name=last]') && !typed('[name=first_en], [name=last_en]')
    })

  // ---- The phone field (R20b; DS-159; BA-96, BA-139): country and code kept in step, the line
  // under them, a whole number taken apart. The server's reader decides; this only shows.
  const latin = (s) => s.replace(/[۰-۹٠-٩]/g, (d) => d.charCodeAt(0) & 15)
  const field = (box) => ({
    country: $('select', box),
    code: $('[data-code]', box),
    number: $('[type=tel]', box),
    was: $('[type=hidden]', box).value,
  })
  const codeOf = (f) => (f.country.selectedOptions[0] || { dataset: {} }).dataset.cc
  // The country of a code: the one chosen, if it has it (Canada keeps 1), else the main one.
  const countryOf = (box, cc) => {
    const f = field(box)
    return (
      (cc && codeOf(f) === cc && f.country.value) ||
      JSON.parse(box.dataset.main)[cc] ||
      ([...f.country.options].find((o) => o.dataset.cc === cc) || { value: '' }).value
    )
  }
  // What follows the country: the example, and (cr-11-T121, MK-96) the tick, which asks only about a
  // country worth remembering.
  const offer = (box, value) => {
    const hint = $('[data-iran]', box)
    if (hint) hint.textContent = value === 'IR' ? hint.dataset.iran : hint.dataset.other
    const keep = $('[data-keep]', box)
    if (keep) keep.hidden = !value || value === 'IR' || value === 'other'
  }
  const setCountry = (box, value) => {
    field(box).country.value = value
    offer(box, value)
  }
  const show = (box, note) => {
    const f = field(box)
    const say = $('[role=status]', box)
    const el = (tag, text, dir) => {
      const e = document.createElement(tag)
      if (text) e.textContent = text
      if (dir) e.dir = dir
      return e
    }
    const next = []
    const cc = f.code.value
    if (cc && (f.country.value === 'other' || codeOf(f) === cc)) {
      const where = el('span', f.country.selectedOptions[0].textContent + box.dataset.sep)
      where.append(el('bdi', `+${cc}`, 'ltr'))
      next.push(where)
    }
    if (note) next.push(el('b', note))
    // Said once: a line that says the same already is left alone.
    if (next.map((n) => n.textContent).join('') !== say.textContent) say.replaceChildren(...next)
  }
  // A choice from the list is said at once; typing waits until it stops.
  const tell = (box, note, now) => {
    clearTimeout(box.telTimer)
    if (now) show(box, note)
    else box.telTimer = setTimeout(show, 500, box, note)
  }
  // The refusal beside the country or the code goes once either is changed.
  const changed = (box) => {
    box.telTouched = true
    $$('[data-code-error]', box).forEach((e) => e.remove())
    $$('select, [data-code]', box).forEach((i) => i.removeAttribute('aria-invalid'))
  }
  const put = (input, value) => {
    if (input.value === value) return
    const end = value.length - (input.value.length - input.selectionStart)
    input.value = value
    if (input === document.activeElement) input.setSelectionRange(end, end)
  }
  const digitsOnly = (raw) => !/[^\d\s+()[\]\p{Pd}\p{Cf}]/u.test(raw)

  const typedCode = (box) => {
    const { code } = field(box)
    const raw = latin(code.value)
    put(code, raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3))
    changed(box)
    setCountry(box, countryOf(box, code.value))
    tell(box, digitsOnly(raw) ? '' : box.dataset.digits)
  }
  // "+964 770 123 4567" or 00964…: its own code, by the list; one the list does not have (BA-139) has
  // three digits, as every code in use without a country there. Nine Tajik digits may begin with 00
  // and are a whole number.
  const codeIn = (box) => {
    const m = /^(\+|00)([1-9]\d{7,})$/.exec(latin(field(box).number.value).replace(/[^\d+]/g, ''))
    if (!m) return []
    const at = (n) => m[2].slice(0, n)
    return [[1, 2, 3].map(at).find((c) => countryOf(box, c)) || at(3), m[1]]
  }
  const split = (box) => {
    const f = field(box)
    const [cc, sign] = codeIn(box)
    if (!cc) return false
    changed(box)
    setCountry(box, countryOf(box, cc) || 'other')
    f.code.value = cc
    // The rest as it was written, its spaces kept.
    let left = sign.length + cc.length
    const at = latin(f.number.value).search(/[\d+]/)
    let i = Math.max(at, 0)
    for (; left > 0; i++) if (/[\d+]/.test(latin(f.number.value[i]))) left--
    f.number.value = latin(f.number.value.slice(i)).trim()
    return true
  }
  const typedNumber = (box, pasted) => {
    const { number } = field(box)
    const raw = latin(number.value)
    put(number, raw.trimStart().replace(/(?!^\+)[^\d ]/g, ''))
    const done = pasted && split(box)
    // (bug cr-11-T121-regression-1) The two come while the number is typed, not when the field is
    // left: there they moved the next control from under the press that left the field.
    if (!done) {
      const [cc] = codeIn(box)
      offer(box, cc ? countryOf(box, cc) : field(box).country.value)
    }
    if (done || !digitsOnly(raw) || $('[role=status] b', box))
      tell(box, digitsOnly(raw) ? '' : box.dataset.digits, done)
  }
  // Leaving a part, or sending: a code whose country the list does not name is "another country".
  // (bug cr-11-sit4-accessibility-2-10; BA-140, MK-91) An emptied code shows no country (BA-139); sent
  // like that, it is "another country" without its code, which is refused as the code.
  const settle = (box, sent) => {
    const f = field(box)
    const named = split(box)
    if (!f.country.value && (sent || f.code.value)) setCountry(box, 'other')
    else if (!named) return
    tell(box, '', true)
  }
  // R20b: on the form for patients abroad the phone opens with the country the visitor lives in,
  // until they touch the phone's own.
  const follow = (form) => {
    const home = $('select[name=country]', form)
    const box = $('[data-tel3]', form)
    if (!home || !box || box.telTouched) return
    const f = field(box)
    const o = [...f.country.options].find((x) => x.value === home.value && x.dataset.cc)
    if (!o || f.number.value !== '' || f.country.value === o.value) return
    setCountry(box, o.value)
    f.code.value = o.dataset.cc
    tell(box, '', true)
  }
  // At start and when the browser puts earlier entries back: one part changed before the script
  // came is followed by the other, by the server's own rule. A refused field stays as it came.
  const open = (box) => {
    const f = field(box)
    if ($('[data-code-error]', box)) return
    const [cc, was] = [codeOf(f), [...f.country.options].find((o) => o.value === f.was)]
    if (cc && f.code.value !== cc) {
      if (f.country.value !== f.was && was && f.code.value === was.dataset.cc) f.code.value = cc
      else setCountry(box, countryOf(box, f.code.value))
      box.telTouched = true
    } else setCountry(box, f.country.value)
    show(box, '')
  }

  const boxOf = (e) => e.target.closest && e.target.closest('[data-tel3]')
  document.addEventListener('input', (e) => {
    const { form, name } = e.target
    if (form && /^(first|last)$/.test(name)) english(form)
    const box = boxOf(e)
    if (!box || e.isComposing) return
    if (e.target.matches('[data-code]')) typedCode(box)
    if (e.target.type === 'tel') typedNumber(box, e.inputType !== 'insertText')
  })
  document.addEventListener('change', (e) => {
    const box = boxOf(e)
    if (box && e.target.tagName === 'SELECT') {
      const cc = codeOf(field(box)) || ''
      changed(box)
      setCountry(box, e.target.value)
      field(box).code.value = cc
      tell(box, cc ? '' : box.dataset.nocode, true)
    } else if (e.target.name === 'country' && e.target.form) follow(e.target.form)
  })
  document.addEventListener('focusout', (e) => {
    const box = boxOf(e)
    if (box && e.target.tagName === 'INPUT') settle(box)
  })
  document.addEventListener(
    'submit',
    (e) => $$('[data-tel3]', e.target).forEach((box) => settle(box, true)),
    true,
  )

  const start = () => {
    $$('form').forEach((form) => {
      english(form)
      $$('[data-tel3]', form).forEach(open)
      follow(form)
    })
    document.documentElement.dataset.fields = ''
  }
  start()
  addEventListener('pageshow', start)
  document.addEventListener('clinic:swap', start)
})()
