import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {getDocument,OPS} from 'pdfjs-dist/legacy/build/pdf.mjs'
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
  async function recognize(){
    await page.click('#convert')
    await page.locator('#result:visible,#notice:visible').first().waitFor({timeout:90000})
    const notice=await page.locator('#notice').textContent()
    console.log('Result:',await page.inputValue('#text'),notice)
    assert.equal(notice,'')
  }
  async function save(type){
    const download=page.waitForEvent('download',{timeout:90000})
    await page.click('#convert')
    const path=dir+'test.'+type
    await (await download).saveAs(path)
    return readFile(path)
  }
  async function inspect(bytes,count,scan=false){
    const task=getDocument({data:new Uint8Array(bytes)})
    const doc=await task.promise
    if(count)assert.equal(doc.numPages,count)
    else assert(doc.numPages>=3)
    let text=''
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i)
      const {fnArray}=await p.getOperatorList()
      assert.equal(fnArray.some(op=>[OPS.paintImageXObject,OPS.paintInlineImageXObject,OPS.paintImageMaskXObject].includes(op)),scan)
      if(!scan)assert(!fnArray.includes(OPS.setTextRenderingMode))
      const content=await p.getTextContent()
      const viewport=p.getViewport({scale:1})
      const surface=doc.canvasFactory.create(Math.ceil(viewport.width),Math.ceil(viewport.height))
      await p.render({canvasContext:surface.context,viewport}).promise
      const rgba=surface.context.getImageData(0,0,surface.canvas.width,surface.canvas.height).data
      assert(rgba.filter((c,k)=>k%4===0 && c<90).length>40,'Page appears blank')
      if(count===2 && !scan && i===1)await writeFile(dir+'text-page.png',surface.canvas.toBuffer('image/png'))
      doc.canvasFactory.destroy(surface)
      const line=content.items.map(item=>item.str).join('')
      console.log(p.view,line.slice(0,100),scan?'image + text':'visible text only')
      text+=line
    }
    await task.destroy()
    return text
  }
  await recognize()
  assert.equal(await page.locator('#text').isEditable(),true)
  const first=await page.inputValue('#text')
  await page.fill('#text','')
  assert(await page.isDisabled('#convert'))
  await page.fill('#text',first+'\n这是校对后添加的文字。\n繁體中文測試：魚鱗')
  await page.click('#next')
  assert.match(await page.inputValue('#text'),/浏览器/)
  await page.click('#prev')
  await page.screenshot({path:dir+'editor.png',fullPage:true})
  const combined=await inspect(await save('pdf'),2)
  assert.match(combined,/这是校对后添加的文字。/)
  assert.match(combined,/繁體中文測試：魚鱗/)
  await page.click('#merge')
  await page.selectOption('#size','letter')
  const files=unzipSync(await save('zip'))
  assert.equal(Object.keys(files).length,2)
  for(const file of Object.values(files))await inspect(file,1)
  await page.click('#merge')
  await page.fill('#text','长文自动换行与分页。'.repeat(200)+'末尾测试')
  assert.match(await inspect(await save('long.pdf'),0),/末尾测试/)
  await page.click('#clear')
  await page.click('#scan')
  await page.setInputFiles('#file',inputs)
  await recognize()
  assert.match(await inspect(await save('scan.pdf'),2,true),/图片文字/)
  await page.click('#clear')
  await page.click('#plain')
  const blank=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=800;c.height=500
    return c.toDataURL().split(',')[1]
  })
  await page.setInputFiles('#file',{name:'blank.png',mimeType:'image/png',buffer:Buffer.from(blank,'base64')})
  await page.click('#convert')
  await page.locator('#result').waitFor({timeout:90000})
  assert(await page.isDisabled('#convert'))
  assert.match(await page.textContent('#notice'),/没有文字/)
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
