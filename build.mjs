import './prepare.mjs'
import {mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'

// Keep esbuild temporary files inside the project on Windows. Some managed
// profiles allow creation in the system temp folder but prevent removal.
if (process.platform === 'win32') {
  const tmp = resolve('node_modules/.cache/build-tmp')
  await mkdir(tmp, {recursive:true})
  process.env.TEMP = process.env.TMP = tmp
}
const {build} = await import('vite')
await build()
