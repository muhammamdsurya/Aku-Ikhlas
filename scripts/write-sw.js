// Lists every file of the build in out/sw.js, so the app opens offline (PW-2, PW-3).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const hash = createHash('sha256')
const files = readdirSync('out', { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative('out', join(e.parentPath, e.name)).split(sep).join('/'))
  .filter((path) => !/^sw\.js$|^404|^_not-found|(^|\/)__next\.|\.map$/.test(path)) // __next.* is only for prefetching, which is off
  .sort()
for (const path of files) hash.update(path).update(readFileSync(join('out', path)))

// Pages are asked for without .html
const urls = files.map((path) => (path === 'index.html' ? '/' : `/${path.replace(/\.html$/, '')}`))
const source = readFileSync('out/sw.js', 'utf8')
const filled = source.replace("VERSION = 'dev'", `VERSION = 'app-${hash.digest('hex').slice(0, 16)}'`).replace('FILES = []', `FILES = ${JSON.stringify(urls)}`)
if (filled.includes('FILES = []')) throw new Error('public/sw.js has no file list to fill')
writeFileSync('out/sw.js', filled)
