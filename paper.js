// Process one photo at a time. Only the currently previewed page needs
// to retain its contrast map, so moving the strength slider is immediate.
export async function analyze(page,index,signal){
  const img=new Image()
  img.src=page.url
  try { await img.decode() } catch {
    throw Object.assign(Error('decode'),{userMessage:'第 '+(index+1)+' 张图片无法读取，请移除后重试。'})
  }
  signal.throwIfAborted()
  const w=img.naturalWidth,h=img.naturalHeight
  const scale=Math.min(1,4400/Math.max(w,h),Math.sqrt(12000000/(w*h)))
  const width=Math.max(1,Math.round((page.angle%180?h:w)*scale))
  const height=Math.max(1,Math.round((page.angle%180?w:h)*scale))
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.translate(width/2,height/2)
  ctx.rotate(page.angle*Math.PI/180)
  const dw=page.angle%180?height:width,dh=page.angle%180?width:height
  ctx.drawImage(img,-dw/2,-dh/2,dw,dh)
  const pixels=ctx.getImageData(0,0,width,height).data
  canvas.width=canvas.height=1
  const worker=new Worker(new URL('./paper.worker.js',import.meta.url),{type:'module'})
  let abort
  try {
    const {scores,detail}=await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason)
      signal.addEventListener('abort',abort,{once:true})
      worker.onerror=reject
      worker.onmessage=e=>resolve(e.data)
      worker.postMessage({pixels,width,height},[pixels.buffer])
    })
    return {width,height,scores,detail,index}
  }finally{
    signal.removeEventListener('abort',abort)
    worker.terminate()
  }
}

// In the strictly binary mode a set bit is white.
// Drop isolated dots while preserving connected strokes and punctuation.
function mask({scores,width,height},strength){
  const threshold=Math.round(10+128*((100-strength)/100)**2)
  const stride=Math.ceil(width/8)
  const bits=new Uint8Array(stride*height).fill(255)
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
    if(scores[i]<threshold)continue
    if(scores[i]<135 &&
       !(scores[i-1]>=threshold || scores[i+1]>=threshold ||
         scores[i-width]>=threshold || scores[i+width]>=threshold ||
         scores[i-width-1]>=threshold || scores[i-width+1]>=threshold ||
         scores[i+width-1]>=threshold || scores[i+width+1]>=threshold))continue
    bits[y*stride+(x>>3)]&=~(128>>(x&7))
  }
  return bits
}

// Use the same tonal curve for the preview and both output formats.
// White remains pure white, and the transparent version uses black ink
// with coverage in the alpha channel (no white fringe on coloured paper).
function tones({detail},strength){
  const lut=new Uint8Array(256)
  const amount=(strength-50)/50
  const start=12-amount*(amount>0?12:110)
  const end=230-amount*(amount>0?155:25)
  for(let i=0;i<256;i++){
    const t=Math.min(1,Math.max(0,(i-start)/(end-start)))
    lut[i]=Math.round(255*(1-t*(.6+.4*t*(3-2*t))))
  }
  const gray=new Uint8Array(detail.length)
  for(let i=0;i<gray.length;i++)gray[i]=lut[detail[i]]
  return gray
}

export function paint(canvas,photo,strength,transparent=false,fine=true){
  const {width,height}=photo
  const pixels=fine?tones(photo,strength):mask(photo,strength)
  const stride=Math.ceil(width/8)
  if(canvas.width!==width || canvas.height!==height){
    canvas.width=width
    canvas.height=height
  }
  const ctx=canvas.getContext('2d')
  const image=ctx.createImageData(width,height)
  const data=image.data
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=4){
    const shade=fine?pixels[i>>2]:(pixels[y*stride+(x>>3)]&(128>>(x&7))?255:0)
    if(transparent)data[i+3]=255-shade
    else {
      data[i]=data[i+1]=data[i+2]=shade
      data[i+3]=255
    }
  }
  ctx.putImageData(image,0,0)
}

async function png(photo,strength,transparent,fine){
  const canvas=document.createElement('canvas')
  paint(canvas,photo,strength,transparent,fine)
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  canvas.width=canvas.height=1
  if(!blob)throw Error('PNG encoding failed')
  return blob
}

async function append(doc,photo,strength,size,pdf,fine){
  const {width,height}=photo
  const image=doc.context.flateStream(fine?tones(photo,strength):mask(photo,strength),{
    Type:'XObject',Subtype:'Image',Width:width,Height:height,
    ColorSpace:'DeviceGray',BitsPerComponent:fine?8:1,Interpolate:false
  })
  let [w,h]=size==='auto'?[width*72/200,height*72/200]:
    size==='a4'?pdf.PageSizes.A4:pdf.PageSizes.Letter
  if(size!=='auto' && width>height)[w,h]=[h,w]
  const s=Math.min(w/width,h/height)
  const page=doc.addPage([w,h])
  const ref=page.node.newXObject('Scan',doc.context.register(image))
  page.pushOperators(pdf.pushGraphicsState(),
    pdf.concatTransformationMatrix(width*s,0,0,height*s,(w-width*s)/2,(h-height*s)/2),
    pdf.drawObject(ref),pdf.popGraphicsState())
}

export async function saveScans(pages,preview,{size,merge,strength,format,signal,progress,fine=true}){
  const image=format!=='pdf'
  const zip=pages.length>1 && (image || !merge)
  const pdf=image?null:await import('pdf-lib')
  const files={}
  const combined=!image && !zip?await pdf.PDFDocument.create():null
  for(let i=0;i<pages.length;i++){
    signal.throwIfAborted()
    progress('正在导出第 '+(i+1)+' / '+pages.length+' 页',Math.round(100*i/pages.length))
    const photo=i===preview.index?preview:await analyze(pages[i],i,signal)
    const name=String(i+1).padStart(3,'0')
    if(image){
      const blob=await png(photo,strength,format==='transparent',fine)
      if(!zip)return blob
      files[name+'.png']=new Uint8Array(await blob.arrayBuffer())
    }else{
      const doc=combined || await pdf.PDFDocument.create()
      await append(doc,photo,strength,size,pdf,fine)
      if(zip)files[name+'.pdf']=await doc.save()
    }
  }
  signal.throwIfAborted()
  if(combined)return new Blob([await combined.save()],{type:'application/pdf'})
  const {zipSync}=await import('fflate')
  return new Blob([zipSync(files,{level:0})],{type:'application/zip'})
}
