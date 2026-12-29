// (cr-4-T8, architecture 3.8 "Repeat visits", D25) The service worker, hand-written, no library.
// The build writes this build's settings into the marked line: its id, the allow-list of public
// built pages and the fingerprinted files' prefix. It touches only same-origin GET requests for
// those two; everything else (booking, outcomes and tickets, check, requests, staff, /preview/,
// visit.ics, every POST) is never answered here and never stored. Fingerprinted files: cache
// first. Pages: the stored copy at once, the network copy kept for next time. (cr-11-T118, D56) `/`,
// whose language follows the visitor's country, and the four homes: the network first, and the
// copy this device had last when it fails or has not answered in 4 s. Nothing is fetched
// ahead: only what the visitor opened. With `kill` (SW_KILL=1) it deletes its caches and leaves.
;(function () {
  var S = /*settings*/ { id: 'dev', kill: false, assets: '/assets/', pages: [], fresh: [] }
  var PAGES = 'pages-' + S.id
  var ASSETS = 'assets-' + S.id
  var MAX_PAGES = 60
  var WAIT = 4000
  var allowed = new Set(S.pages.concat(S.fresh))

  function dropAll(keep) {
    return caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) {
            return keep.indexOf(k) < 0
          })
          .map(function (k) {
            return caches.delete(k)
          }),
      )
    })
  }

  self.addEventListener('install', function () {
    self.skipWaiting()
  })

  if (S.kill) {
    self.addEventListener('activate', function (e) {
      e.waitUntil(
        dropAll([]).then(function () {
          return self.registration.unregister()
        }),
      )
    })
    return
  }

  // A new build id: every older cache goes.
  self.addEventListener('activate', function (e) {
    e.waitUntil(
      dropAll([PAGES, ASSETS]).then(function () {
        return self.clients.claim()
      }),
    )
  })

  // Which cache a URL belongs in, or '' for "not ours".
  function kind(url) {
    if (url.origin !== location.origin || url.search !== '') return ''
    if (url.pathname.indexOf(S.assets) === 0) return ASSETS
    return allowed.has(url.pathname) ? PAGES : ''
  }

  // Only a plain 200 from this origin that does not forbid storing.
  function storable(res) {
    return (
      res.status === 200 &&
      res.type === 'basic' &&
      !res.redirected &&
      !/no-store/i.test(res.headers.get('Cache-Control') || '')
    )
  }

  function keep(name, key, res) {
    return caches.open(name).then(function (cache) {
      return cache.put(key, res).then(function () {
        if (name !== PAGES) return undefined
        return cache.keys().then(function (keys) {
          return Promise.all(
            keys.slice(0, Math.max(0, keys.length - MAX_PAGES)).map(function (k) {
              return cache.delete(k)
            }),
          )
        })
      })
    })
  }

  function fromNetwork(request, name, key) {
    return fetch(request).then(function (res) {
      if (!storable(res)) return res
      return keep(name, key, res.clone()).then(
        function () {
          return res
        },
        function () {
          return res
        },
      )
    })
  }

  self.addEventListener('fetch', function (e) {
    var request = e.request
    if (request.method !== 'GET') return
    var url = new URL(request.url)
    var name = kind(url)
    if (name === '') return
    var key = url.origin + url.pathname
    e.respondWith(
      caches
        .open(name)
        .then(function (cache) {
          return cache.match(key, { ignoreVary: true })
        })
        .then(function (hit) {
          if (!hit) return fromNetwork(request, name, key)
          if (name !== PAGES) return hit
          var answer = fromNetwork(request, name, key).catch(function () {
            return hit
          })
          e.waitUntil(answer)
          if (S.fresh.indexOf(url.pathname) < 0) return hit
          return Promise.race([
            answer,
            new Promise(function (resolve) {
              setTimeout(function () {
                resolve(hit)
              }, WAIT)
            }),
          ])
        }),
    )
  })

  // The first page a visitor opens is loaded before this worker exists. site.js then names that
  // page and the files it loaded; each is fetched once more (from the browser's own cache where it
  // can be) and kept, but only if it is on the allow-list or under the assets prefix.
  self.addEventListener('message', function (e) {
    var urls = e.data && Array.isArray(e.data.opened) ? e.data.opened.slice(0, 50) : []
    e.waitUntil(
      Promise.all(
        urls.map(function (raw) {
          var url
          try {
            url = new URL(String(raw), location.origin)
          } catch {
            return undefined
          }
          var name = kind(url)
          if (name === '') return undefined
          var key = url.origin + url.pathname
          return caches
            .open(name)
            .then(function (cache) {
              return cache.match(key, { ignoreVary: true })
            })
            .then(function (hit) {
              return hit ? undefined : fromNetwork(key, name, key)
            })
            .catch(function () {
              return undefined
            })
        }),
      ),
    )
  })
})()
