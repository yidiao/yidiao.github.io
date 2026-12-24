// A sliding maximum followed by a sliding minimum estimates the local paper
// brightness. This closes narrow ink strokes while following broad shadows.
// Each sample enters and leaves the monotonic queue at most once per pass.
function extrema(src,dst,width,height,radius,vertical,maximize){
  const length=vertical?height:width, stride=vertical?width:1
  const queue=new Int32Array(length)
  const end=vertical?width:height
  for(let row=0;row<end;row++){
    const start=vertical?row:row*width
    let head=0,tail=0,right=0
    for(let x=0;x<length;x++){
      const target=start+x*stride
      if(head<tail && queue[head]<target-radius*stride)head++
      while(right<length && right<=x+radius){
        const add=start+right++*stride
        const value=src[add]
        while(tail>head && (maximize?src[queue[tail-1]]<=value:src[queue[tail-1]]>=value))tail--
        queue[tail++]=add
      }
      dst[target]=src[queue[head]]
    }
  }
}

function analyze(rgba,w,h){
  const gray=new Uint8Array(w*h)
  const tmp=new Uint8Array(w*h)
  const paper=new Uint8Array(w*h)
  for(let i=0,p=0;i<gray.length;i++,p+=4){
    gray[i]=(77*rgba[p]+150*rgba[p+1]+29*rgba[p+2]+128)>>8
  }
  // Dampen high-frequency sensor noise before estimating illumination.
  paper.set(gray)
  for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
    paper[i]=(4*gray[i]+gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]+4)>>3
  }
  const radius=Math.max(6,Math.round(Math.min(w,h)*0.013))
  for(const max of [true,false]){
    extrema(paper,tmp,w,h,radius,false,max)
    extrema(tmp,paper,w,h,radius,true,max)
  }
  // Score each pixel by contrast with the paper at its position. Keep
  // dense, almost-black ink even in strokes wider than the local window.
  for(let i=0;i<gray.length;i++){
    const bg=Math.max(55,paper[i])
    tmp[i]=Math.max(0,Math.round((bg-gray[i])*255/(bg+24)))
  }
  return tmp
}

self.onmessage=({data:{width,height,pixels}})=>{
  const scores=analyze(pixels,width,height)
  self.postMessage(scores,[scores.buffer])
}
