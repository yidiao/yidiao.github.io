import {createWorker, PSM} from 'tesseract.js'
import {PDFDocument, PDFName, PageSizes} from 'pdf-lib'
import {zipSync} from 'fflate'

async function raster(page, number) {
  const img = new Image()
  img.src=page.url
  try { await img.decode() } catch {
    throw Object.assign(new Error('decode'),{userMessage:'第 '+number+' 张图片无法读取，请移除后重新添加。'})
  }
  const {naturalWidth:w,naturalHeight:h}=img
  // Bound memory use for phone photos, and enlarge small screenshots for OCR.
  const scale=Math.min(2,3400/Math.max(w,h),Math.sqrt(8400000/(w*h)),Math.max(1,1500/Math.max(w,h)))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round((page.angle%180?h:w)*scale))
  canvas.height=Math.max(1,Math.round((page.angle%180?w:h)*scale))
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.translate(canvas.width/2,canvas.height/2)
  ctx.rotate(page.angle*Math.PI/180)
  ctx.drawImage(img,-w*scale/2,-h*scale/2,w*scale,h*scale)
  return canvas
}

function clean(text) {
  return text.trim().replace(/(?<=[\u3400-\u9fff，。；：！？、])[^\S\n]+(?=[\u3400-\u9fff，。；：！？、])/g,'')
}

// Keep Tesseract's original image and Unicode-mapped GlyphLessFont. Its default
// renderer inserts a literal space after every word, including Chinese tokens.
// Place one invisible string per recognised line using its actual bounding box.
function alignText(one,blocks,image){
  const page=one.getPage(0)
  const resources=page.node.Resources()
  const font=resources.lookup(PDFName.of('Font'))?.keys()[0]
  const picture=resources.lookup(PDFName.of('XObject'))?.keys()[0]
  if(!font || !picture || !blocks?.length) return
  const w=page.getWidth(),h=page.getHeight()
  const sx=w/image.width,sy=h/image.height
  const commands=[`q ${w} 0 0 ${h} 0 0 cm ${picture} Do Q`,'BT 3 Tr']
  for(const block of blocks) for(const paragraph of block.paragraphs) for(const line of paragraph.lines){
    const text=clean(line.text)
    if(!text)continue
    const {x0,y0,x1,y1}=line.bbox
    const height=Math.max((y1-y0)*sy,1)
    // GlyphLessFont has a fixed advance of half an em per UTF-16 unit.
    const stretch=200*(x1-x0)*sx/(height*text.length)
    let hex=''
    for(let i=0;i<text.length;i++) hex+=text.charCodeAt(i).toString(16).padStart(4,'0')
    commands.push(`${font} ${height} Tf ${stretch.toFixed(3)} Tz 1 0 0 1 ${x0*sx} ${h-y1*sy} Tm <${hex}> Tj`)
  }
  if(commands.length===2)return
  commands.push('ET')
  const stream=one.context.flateStream(commands.join('\n'))
  page.node.set(PDFName.of('Contents'),one.context.register(stream))
}

async function append(doc,data,image,size){
  const one=await PDFDocument.load(data.pdf)
  alignText(one,data.blocks,image)
  if(size==='auto'){
    const [page]=await doc.copyPages(one,[0])
    doc.addPage(page)
  }else{
    const sheet=await doc.embedPage(one.getPage(0))
    let [w,h]=size==='a4'?PageSizes.A4:PageSizes.Letter
    if(sheet.width>sheet.height) [w,h]=[h,w]
    const scale=Math.min(w/sheet.width,h/sheet.height)
    const {width,height}=sheet.scale(scale)
    doc.addPage([w,h]).drawPage(sheet,{width,height,x:(w-width)/2,y:(h-height)/2})
  }
}

export async function recognize(pages,lang,scan,signal,progress){
  const base=new URL('./ocr/',document.baseURI).href
  const output=[]
  let worker, index=0, fail
  const failure=new Promise((_,reject)=>{fail=reject})
  const abort=()=>fail(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  const task=async()=>{
    worker=await createWorker(lang,1,{
      workerPath:base+'worker.min.js',corePath:base,langPath:base.slice(0,-1),
      workerBlobURL:false,errorHandler:fail,
      logger:({status,progress:p})=>{
        if(signal.aborted)return
        if(status==='loading language traineddata')progress('正在加载语言包…',4+p*7)
        if(status==='recognizing text')progress('正在识别第 '+(index+1)+' / '+pages.length+' 页',12+84*(index+p)/pages.length)
      }
    })
    if(signal.aborted){await worker.terminate();return}
    await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO,user_defined_dpi:'150'})
    for(const page of pages){
      signal.throwIfAborted()
      progress('正在处理第 '+(index+1)+' / '+pages.length+' 页',12+84*index/pages.length)
      const image=await raster(page,index+1)
      signal.throwIfAborted()
      const formats={text:true,pdf:scan,blocks:scan}
      let {data}=await worker.recognize(image,{pdfTitle:'Scanned page'},formats)
      if(!data.text.trim() && !signal.aborted){
        progress('正在重新识别第 '+(index+1)+' 页…',12+84*index/pages.length)
        const retry=await worker.recognize(image,{tessedit_pageseg_mode:PSM.SINGLE_BLOCK},formats)
        if(retry.data.text.trim())data=retry.data
      }
      signal.throwIfAborted()
      const item={text:clean(data.text)}
      if(scan) Object.assign(item,{data,image:{width:image.width,height:image.height}})
      output.push(item)
      image.width=image.height=1
      index++
    }
    return output
  }
  try {
    return await Promise.race([task(),failure])
  } finally {
    signal.removeEventListener('abort',abort)
    await worker?.terminate()
  }
}

export async function exportPDF(items,size,merge,scan){
  const combined=merge || items.length===1
  const files={}
  const {renderText}=scan?{}:await import('./typeset.js')
  async function makeDocument(group){
    const doc=await PDFDocument.create()
    if(scan){
      for(const {data,image} of group)await append(doc,data,image,size)
    }else{
      await renderText(doc,group.map(item=>item.text),size)
    }
    return doc.save()
  }
  if(combined)return new Blob([await makeDocument(items)],{type:'application/pdf'})
  for(const [index,item] of items.entries()){
    files[String(index+1).padStart(3,'0')+'.pdf']=await makeDocument([item])
  }
  return new Blob([zipSync(files,{level:0})],{type:'application/zip'})
}
