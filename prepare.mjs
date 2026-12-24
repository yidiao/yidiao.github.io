import { mkdir, copyFile } from 'node:fs/promises'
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
