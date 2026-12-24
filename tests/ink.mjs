import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'

// Start with known lettering, then vary the paper illumination, pen pressure
// and sensor noise. Compare both processing modes with the same clean target.
export async function checkInk(page,dir){
  const sample=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=420;c.height=360
    const ctx=c.getContext('2d',{willReadFrequently:true})
    ctx.fillStyle='#fff';ctx.fillRect(0,0,420,360)
    ctx.fillStyle='#000'
    ctx.font='bold 25px Microsoft YaHei, sans-serif'
    ctx.fillText('读书笔记  /  第三页',26,47)
    ctx.font='16px Microsoft YaHei, sans-serif'
    ctx.fillText('湖面微风，山间薄雾。清晨六点四十分。',26,89)
    ctx.fillText('小字与标点  3.14159   06:40   8.06%',26,120)
    ctx.font='21px Microsoft YaHei, sans-serif'
    ctx.fillText('铅笔轻写的一行字',26,183)
    ctx.font='17px Microsoft YaHei, sans-serif'
    ctx.fillText('薄薄的纸，浅浅的字迹。',26,221)
    ctx.lineCap='round'
    for(let i=0;i<3;i++){
      const x=33+i*99
      ctx.lineWidth=1.05+.35*i
      ctx.beginPath();ctx.moveTo(x,302)
      ctx.bezierCurveTo(x+62,235,x+62,327,x+32,308)
      ctx.bezierCurveTo(x+8,288,x+92,273,x+99,302)
      ctx.stroke()
    }
    const target=c.toDataURL()
    const im=ctx.getImageData(0,0,420,360),d=im.data
    let seed=157
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    for(let i=0;i<d.length;i+=4){
      const x=i/4%420,y=Math.floor(i/1680)
      const bg=155+80*Math.sin(.15+2.5*x/420+.6*y/360)
      const ink=1-d[i]/255
      const weight=y<144?.88:y<250?.165+.035*Math.sin(x/55):.11+.52*x/420
      const noise=7*(random()+random()-1)
      const lum=bg*(1-weight*ink)+noise
      d[i]=lum;d[i+1]=lum*.945;d[i+2]=lum*.82
    }
    ctx.putImageData(im,0,0)
    return {target,photo:c.toDataURL('image/jpeg',.94)}
  })
  await page.setInputFiles('#file',{name:'notes.jpg',mimeType:'image/jpeg',buffer:Buffer.from(sample.photo.split(',')[1],'base64')})
  await page.click('#convert')
  await page.waitForSelector('#proof:visible')
  assert.equal(await page.getAttribute('#fine','aria-pressed'),'true')
  const capture=()=>page.locator('#paper').evaluate(c=>c.toDataURL())
  const fine=await capture()
  await page.click('#zoom')
  await page.click('#binary')
  const binary=await capture()
  await page.click('#compare')
  assert(await page.isVisible('#original'))
  await page.click('#fine')
  assert.equal(await capture(),fine)
  await page.locator('#lightbox #strength').fill('75')
  await page.waitForFunction(start=>document.querySelector('#paper').toDataURL()!==start,fine,{timeout:5000})
  await page.click('#lightbox #standard')
  assert.equal(await capture(),fine)
  await page.setViewportSize({width:390,height:844})
  assert(await page.evaluate(()=>document.querySelector('#lightbox').scrollWidth<=document.querySelector('#lightbox').clientWidth))
  await page.screenshot({path:dir+'zoom-mobile.png'})
  await page.setViewportSize({width:1280,height:840})
  await page.click('#dismiss')
  await page.waitForSelector('#proof canvas')
  const metrics=await page.evaluate(async src=>{
    const images=await Promise.all(src.map(async s=>{
      const img=new Image();img.src=s;await img.decode();return img
    }))
    const c=document.createElement('canvas')
    c.width=420;c.height=360
    const ctx=c.getContext('2d',{willReadFrequently:true})
    const [target,old,fine]=images.map(img=>{
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,420,360).data
    })
    function measure(data){
      let darkError=0,darkTotal=0,faint=0,retained=0,noise=0,gray=0
      for(let i=0;i<data.length;i+=4){
        const y=Math.floor(i/1680)
        if(y<144){
          darkError+=Math.abs(data[i]-target[i])
          darkTotal+=255-target[i]
        }else if(y<250 && target[i]<80){
          faint++
          if(data[i]<128)retained++
        }
        if((y>124 && y<151 || y>321) && data[i]<200)noise++
        if(data[i]>0 && data[i]<255)gray++
      }
      return {error:darkError/darkTotal,recall:retained/faint,noise,gray}
    }
    c.width=420*3+4;c.height=409
    ctx.fillStyle='#e2e2da';ctx.fillRect(0,0,c.width,c.height)
    for(const [col,id] of [3,1,2].entries()){
      ctx.fillStyle='#faf9f4';ctx.fillRect(col*422,0,420,49)
      ctx.fillStyle='#21211d';ctx.font='bold 18px Microsoft YaHei, sans-serif'
      ctx.fillText(['模拟原图','纯黑白','精细还原'][col],col*422+25,31)
      ctx.drawImage(images[id],col*422,49)
    }
    return {old:measure(old),fine:measure(fine),proof:c.toDataURL().split(',')[1]}
  },[sample.target,binary,fine,sample.photo])
  await writeFile(dir+'ink-comparison.png',Buffer.from(metrics.proof,'base64'))
  console.log('Dark ink error / faint core recall / blank band noise / edge pixels',metrics.old,metrics.fine)
  assert(metrics.fine.recall>metrics.old.recall && metrics.fine.recall>.86)
  assert(metrics.fine.error<metrics.old.error)
  assert(metrics.fine.noise<10)
  assert(metrics.fine.gray>500 && metrics.old.gray===0)
  async function download(format){
    await page.selectOption('#format',format)
    const pending=page.waitForEvent('download')
    await page.click('#convert')
    const saved=await pending
    const stream=await saved.createReadStream()
    return stream.toArray().then(parts=>Buffer.concat(parts))
  }
  const png=await download('png'),alpha=await download('transparent')
  const pdf=await download('pdf')
  await writeFile(dir+'fine.pdf',pdf)
  const task=getDocument({data:new Uint8Array(pdf)})
  const doc=await task.promise
  const sheet=await doc.getPage(1)
  const surface=doc.canvasFactory.create(420,360)
  await sheet.render({canvasContext:surface.context,viewport:sheet.getViewport({scale:200/72})}).promise
  const rendered=surface.canvas.toBuffer('image/png')
  doc.canvasFactory.destroy(surface)
  await task.destroy()
  const differences=await page.evaluate(async urls=>{
    const c=document.createElement('canvas')
    c.width=420;c.height=360
    const ctx=c.getContext('2d',{willReadFrequently:true})
    const arrays=[]
    for(const url of urls){
      const img=new Image();img.src=url;await img.decode()
      ctx.clearRect(0,0,420,360);ctx.drawImage(img,0,0)
      arrays.push(ctx.getImageData(0,0,420,360).data)
    }
    const [fine,white,alpha,pdf]=arrays
    let pngDiff=0,alphaDiff=0,pdfDiff=0
    for(let i=0;i<fine.length;i+=4){
      if(fine[i]!==white[i] || white[i+3]!==255)pngDiff++
      if(alpha[i]!==0 || alpha[i+3]!==255-fine[i])alphaDiff++
      if(pdf[i]!==fine[i])pdfDiff++
    }
    return {pngDiff,alphaDiff,pdfDiff}
  },[fine,...[png,alpha,rendered].map(buf=>'data:image/png;base64,'+buf.toString('base64'))])
  console.log('Preview vs export',differences)
  assert.deepEqual(differences,{pngDiff:0,alphaDiff:0,pdfDiff:0})
  await page.click('#clear')
  await page.click('#binary')
}
