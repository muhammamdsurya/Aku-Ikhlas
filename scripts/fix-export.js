// Next.js on Windows writes prefetch files as `__next.x/a/__PAGE__.txt`, but the browser asks for `__next.x.a.__PAGE__.txt`.
// The 404 sometimes leaves a page empty. Linux builds (Vercel) already have the right names, so this does nothing there.
import { readdirSync, renameSync, rmSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const folders = readdirSync('out', { recursive: true, withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith('__next.'))
for (const { parentPath, name } of folders) {
  const folder = join(parentPath, name)
  for (const file of readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
    const path = join(file.parentPath, file.name)
    renameSync(path, join(parentPath, [name, ...relative(folder, path).split(sep)].join('.')))
  }
  rmSync(folder, { recursive: true })
}
