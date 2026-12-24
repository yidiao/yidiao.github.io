import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {getDocument,OPS} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {checkInk} from './ink.mjs'
const dir=process.env.LIVE?'.test-output/live/':'.test-output/'
await mkdir(dir,{recursive:true})
const server=await preview({preview:{host:'127.0.0.1',port:4813}})
const url=process.env.LIVE?'https://yidiao.github.io/':server.resolvedUrls.local[0]
const browser=await chromium.launch({channel:process.env.BROWSER || 'chrome',headless:true})
try {
  const page=await browser.newPage({viewport:{width:1440,height:940}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e);console.error(e)})
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,200))})
  page.on('request',req=>{if(!req.url().startsWith(url) && req.url().startsWith('http'))errors.push(req.url())})
  const response=await page.goto(process.env.LIVE?url+'?v='+process.env.LIVE:url)
  console.log('Site',response.status(),page.url(),await page.title())
  assert.equal(response.status(),200)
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
  assert.equal(await page.getAttribute('#bw','aria-pressed'),'true')
  await checkInk(page,dir)
  const fixture=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=940;c.height=540
    const ctx=c.getContext('2d')
    const paper=ctx.createLinearGradient(0,0,940,250)
    paper.addColorStop(0,'#776858');paper.addColorStop(.48,'#ecd8ac')
    paper.addColorStop(.7,'#fff1cd');paper.addColorStop(1,'#a69a81')
    ctx.fillStyle=paper;ctx.fillRect(0,0,940,540)
    ctx.fillStyle='#25211b'
    ctx.font='bold 49px Microsoft YaHei,sans-serif'
    ctx.fillText('读书笔记',78,120)
    ctx.font='34px Microsoft YaHei,sans-serif'
    ctx.fillText('纸张有底色，文字保留原来的位置。',78,225)
    ctx.fillText('Document scan   /   2026',78,298)
    ctx.fillRect(80,155,775,2)
    ctx.lineWidth=5;ctx.lineCap='round';ctx.strokeStyle='#213888'
    ctx.beginPath();ctx.moveTo(99,426)
    ctx.bezierCurveTo(160,465,195,310,227,370)
    ctx.bezierCurveTo(250,439,165,478,184,414)
    ctx.bezierCurveTo(201,370,255,450,280,407)
    ctx.bezierCurveTo(325,366,260,439,330,412)
    ctx.lineTo(448,399);ctx.stroke()
    ctx.fillStyle='rgba(30,30,30,.14)';ctx.fillRect(685,390,95,5)
    return c.toDataURL().split(',')[1]
  })
  const photo={name:'paper.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')}
  await writeFile(dir+'before.png',photo.buffer)
  await page.setInputFiles('#file',photo)
  async function startScan(){
    await page.click('#convert')
    await page.locator('#proof:visible,#notice:visible').first().waitFor()
    assert.equal(await page.textContent('#notice'),'')
    await page.waitForSelector('#paper:visible')
  }
  await startScan()
  await page.screenshot({path:dir+'scan-ui.png',fullPage:true})
  await page.click('#compare')
  assert(await page.isVisible('#original'))
  await page.click('#compare')
  await page.click('#zoom')
  assert(await page.isVisible('#lightbox canvas'))
  await page.keyboard.press('Escape')
  await page.waitForSelector('#proof canvas')
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:dir+'scan-mobile.png',fullPage:true})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewportSize({width:1280,height:840})
  const ink=()=>page.evaluate(()=>document.querySelector('#paper').getContext('2d').getImageData(0,0,940,540).data.filter((v,i)=>i%4===0 && !v).length)
  const normal=await ink()
  await page.fill('#strength','95')
  await page.waitForTimeout(200)
  assert(await ink()>normal)
  await page.click('#standard')
  await page.selectOption('#format','png')
  const white=await save('png')
  await page.selectOption('#format','transparent')
  const transparent=await save('alpha.png')
  for(const [i,file] of [white,transparent].entries()){
    const stats=await page.evaluate(async b64=>{
      const img=new Image()
      img.src='data:image/png;base64,'+b64;await img.decode()
      const c=document.createElement('canvas')
      c.width=img.width;c.height=img.height
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0)
      const data=ctx.getImageData(0,0,c.width,c.height).data
      let black=0,white=0,clear=0,writing=0,noise=0
      for(let n=0;n<data.length;n+=4){
        const x=n/4%c.width,y=Math.floor(n/4/c.width)
        if(data[n+3]===0)clear++
        else if(!data[n]&&!data[n+1]&&!data[n+2] && data[n+3]===255){
          black++
          if(x<60||x>880||y<50||y>480)noise++
          if(y>330 && x<500)writing++
        }else if(data[n]===255&&data[n+1]===255&&data[n+2]===255&&data[n+3]===255)white++
      }
      return {black,white,clear,writing,noise}
    },file.toString('base64'))
    console.log('Output pixel counts',stats)
    assert.equal(stats.black,normal)
    assert.equal(stats.black+(i?stats.clear:stats.white),940*540)
    assert.equal(stats.noise,0)
    assert(stats.writing>1400)
  }
  await page.selectOption('#format','pdf')
  const scanned=await save('bw.pdf')
  const pdfTask=getDocument({data:new Uint8Array(scanned)})
  const testPDF=await pdfTask.promise
  const p=await testPDF.getPage(1)
  assert.equal((await p.getTextContent()).items.length,0)
  const surface=testPDF.canvasFactory.create(940,540)
  await p.render({canvasContext:surface.context,viewport:p.getViewport({scale:200/72})}).promise
  const rendered=surface.context.getImageData(0,0,940,540).data
  const black=rendered.filter((v,i)=>i%4===0 && v<128).length
  console.log('PDF ink pixels',black,normal)
  assert(Math.abs(black-normal)<normal*.04)
  await writeFile(dir+'rendered.png',surface.canvas.toBuffer('image/png'))
  testPDF.canvasFactory.destroy(surface);await pdfTask.destroy()
  await page.click('#manage')
  await page.setInputFiles('#file',inputs.slice(0,1))
  await startScan()
  await page.click('#after')
  await page.waitForSelector('#proof:visible')
  assert.match(await page.textContent('#position'),/2 \/ 2/)
  await page.selectOption('#format','png')
  assert.equal(Object.keys(unzipSync(await save('images.zip'))).length,2)
  await page.selectOption('#format','pdf')
  const batch=getDocument({data:new Uint8Array(await save('batch.pdf'))})
  assert.equal((await batch.promise).numPages,2)
  await batch.destroy()
  await page.click('#clear')
  await page.click('#plain')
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
