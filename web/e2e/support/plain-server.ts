// A plain static file server for the preview folder (tools/preview): files and nothing else, as
// a static host serves them. No policy header, GET and HEAD only, the folder's 404.html for an
// unknown path.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { TYPES, type StaticServer } from './server.js'

const MORE: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.ics': 'text/calendar; charset=utf-8',
}
const isFile = (path: string) => existsSync(path) && statSync(path).isFile()

export async function startPlainServer(root: string): Promise<StaticServer> {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    let file = join(root, normalize(decodeURIComponent(pathname)))
    if (!file.startsWith(root + sep) && file !== root) file = root
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: `${pathname}/` }).end()
        return
      }
      file = join(file, 'index.html')
    }
    const found = isFile(file)
    if (!found) file = join(root, '404.html')
    const type = TYPES[extname(file)] ?? MORE[extname(file)] ?? 'application/octet-stream'
    const body = isFile(file) ? readFileSync(file) : 'not found'
    res.writeHead(found ? 200 : 404, { 'Content-Type': type }).end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    url: `http://127.0.0.1:${String(port)}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections()
        server.close((e) => {
          if (e) reject(e)
          else resolve()
        })
      }),
  }
}
