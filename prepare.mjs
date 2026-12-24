import { mkdir, copyFile, readdir, readFile, writeFile } from 'node:fs/promises'
import fontkit from '@pdf-lib/fontkit'
import woff from 'wawoff2'
const dest = 'public/ocr'
await mkdir(dest, {recursive:true})
async function copy(path, name = path.split('/').pop()) {
  await copyFile('node_modules/'+path, dest+'/'+name)
}
await copy('tesseract.js/dist/worker.min.js')
await copy('tesseract.js/dist/worker.min.js.LICENSE.txt')
await copy('tesseract.js-core/LICENSE','LICENSE.txt')
for (const suffix of ['lstm','simd-lstm']) {
  await copy('tesseract.js-core/tesseract-core-'+suffix+'.wasm.js')
}
for (const language of ['chi_sim','chi_tra','eng']) {
  await copy('@tesseract.js-data/'+language+'/4.0.0_best_int/'+language+'.traineddata.gz')
}

// Keep the common glyphs in one file. Load additional ranges only when needed.
const common='node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff2'
const body=await woff.decompress(await readFile(common))
await writeFile(dest+'/body.ttf',body)
const known=new Set(fontkit.create(body).characterSet)
const ranges={}
for(const variant of ['sc','tc']){
  const family='@fontsource/noto-sans-'+variant
  const fonts='node_modules/'+family+'/files/'
  await copy(family+'/LICENSE','NotoSans-'+variant+'-LICENSE.txt')
  for(const name of await readdir(fonts)){
    const match=/^noto-sans-([st]c-[\w-]+)-400-normal\.woff2$/.exec(name)
    if(!match || name.includes('chinese-'))continue
    const data=await woff.decompress(await readFile(fonts+name))
    const chars=fontkit.create(data).characterSet.filter(c=>!known.has(c))
    if(!chars.length) continue
    await writeFile(dest+'/extra-'+match[1]+'.ttf',data)
    for(const code of chars) {
      ranges[code]=match[1]
      known.add(code)
    }
  }
}
await writeFile(dest+'/ranges.json',JSON.stringify(ranges))
