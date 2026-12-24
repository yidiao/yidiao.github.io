import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {readFile,mkdir} from 'node:fs/promises'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
const dir='.test-output/'
await mkdir(dir,{recursive:true})
const server=await preview({preview:{host:'127.0.0.1',port:4813}})
const url=server.resolvedUrls.local[0]
const browser=await chromium.launch({channel:process.env.BROWSER || 'chrome',headless:true})
try {
  const page=await browser.newPage({viewport:{width:1440,height:940}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e);console.error(e)})
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,200))})
  page.on('request',req=>{if(!req.url().startsWith(url) && req.url().startsWith('http'))errors.push(req.url())})
  await page.goto(url)
  await page.screenshot({path:dir+'desktop.png',fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:dir+'mobile.png',fullPage:true})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewportSize({width:1280,height:840})
  const inputs=[]
  for(const [i,lines] of [['图片文字识别测试','Hello World 2026'],['浏览器本地处理','Online Tools 123']].entries()){
    const data=await page.evaluate(lines=>{
      const c=document.createElement('canvas')
      c.width=1300;c.height=650
      const ctx=c.getContext('2d')
      ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
      ctx.fillStyle='black';ctx.font='72px Microsoft YaHei, sans-serif'
      lines.forEach((s,i)=>ctx.fillText(s,105,200+i*140))
      return c.toDataURL().split(',')[1]
    },lines)
    inputs.push({name:i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
  }
  await page.setInputFiles('#file',inputs)
  await page.getByTitle('下移').first().click()
  assert.equal(await page.locator('.filename').first().textContent(),'1.png')
  await page.getByTitle('上移').last().click()
  async function run(type){
    await page.click('#convert')
    await page.locator('#result:visible,#notice:visible').first().waitFor({timeout:90000})
    const notice=await page.locator('#notice').textContent()
    console.log('Result:',await page.inputValue('#text'),notice)
    assert.equal(notice,'')
    const download=page.waitForEvent('download')
    await page.click('#convert')
    const path=dir+'test.'+type
    await (await download).saveAs(path)
    return readFile(path)
  }
  async function inspect(bytes,count){
    const task=getDocument({data:new Uint8Array(bytes)})
    const doc=await task.promise
    assert.equal(doc.numPages,count)
    let text=''
    for(let i=1;i<=count;i++){
      const p=await doc.getPage(i)
      const content=await p.getTextContent()
      const viewport=p.getViewport({scale:1})
      const surface=doc.canvasFactory.create(Math.ceil(viewport.width),Math.ceil(viewport.height))
      await p.render({canvasContext:surface.context,viewport}).promise
      const rgba=surface.context.getImageData(0,0,surface.canvas.width,surface.canvas.height).data
      assert(rgba.filter((c,k)=>k%4===0 && c<90).length>1000,'Scanned page appears blank')
      doc.canvasFactory.destroy(surface)
      const line=content.items.map(item=>item.str).join('')
      console.log(p.view,line)
      text+=line
    }
    await task.destroy()
    return text
  }
  const combined=await inspect(await run('pdf'),2)
  await page.click('#merge')
  await page.selectOption('#size','a4')
  const files=unzipSync(await run('zip'))
  assert.equal(Object.keys(files).length,2)
  for(const file of Object.values(files))await inspect(file,1)
  await page.click('#clear')
  await page.click('#theme')
  await page.waitForTimeout(300)
  await page.screenshot({path:dir+'dark.png',fullPage:true})
  assert.match(combined,/Hello\s*World/)
  assert.match(combined,/图片文字/)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.httpServer.close()
}
