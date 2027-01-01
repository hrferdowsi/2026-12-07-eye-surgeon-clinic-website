import type { WebRenderer } from '../../src/renderer-core.js'

/** A renderer with the view model of the page `page` changed on its way in: a gallery state drawn
 *  with other data. */
export function changedVm(
  renderer: WebRenderer,
  page: string,
  change: (vm: never) => unknown,
): WebRenderer {
  const wrap = (part: object): object =>
    new Proxy(part, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key)
        if (typeof value === 'function')
          return key === page
            ? (vm: never) => (value as (x: unknown) => string).call(target, change(vm))
            : (value.bind(target) as unknown)
        return typeof value === 'object' && value !== null ? wrap(value) : value
      },
    })
  return wrap(renderer) as WebRenderer
}
