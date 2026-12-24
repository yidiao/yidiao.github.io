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

// Estimate the contrast of the bare paper in small tiles. Using the lower
// part of the histogram keeps dark type out of the grain estimate.
function noiseFloor(scores,w,h){
  const size=48,cols=Math.ceil(w/size),rows=Math.ceil(h/size)
  const levels=new Float32Array(cols*rows)
  const hist=new Uint32Array(64)
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    hist.fill(0)
    const x2=Math.min(w,(x+1)*size),y2=Math.min(h,(y+1)*size)
    const n=(x2-x*size)*(y2-y*size)
    for(let row=y*size;row<y2;row++){
      for(let i=row*w+x*size;i<row*w+x2;i++)hist[Math.min(63,scores[i])]++
    }
    let count=0,low=0,mid=0
    for(let k=0;k<hist.length;k++){
      count+=hist[k]
      if(count<n*.18)low=k+1
      if(count>=n*.42){mid=k;break}
    }
    levels[y*cols+x]=Math.min(28,Math.max(8,mid+2.5*(mid-low)))
  }
  // Interpolate between tile centres to avoid seams through thin strokes.
  const noise=new Uint8Array(w*h)
  for(let y=0;y<h;y++){
    const v=Math.min(rows-1,Math.max(0,(y+.5)/size-.5))
    const top=Math.floor(v)*cols,bottom=Math.ceil(v)*cols,fy=v%1
    for(let x=0;x<w;x++){
      const u=Math.min(cols-1,Math.max(0,(x+.5)/size-.5))
      const l=Math.floor(u),r=Math.ceil(u),fx=u-l
      const a=levels[top+l]*(1-fx)+levels[top+r]*fx
      const b=levels[bottom+l]*(1-fx)+levels[bottom+r]*fx
      noise[y*w+x]=Math.round(a*(1-fy)+b*fy)
    }
  }
  return noise
}

// Preserve partial ink coverage at the edges of strokes. A nearby dark
// stroke determines the local scale, so pale strokes can be lifted without
// turning the gaps between dark strokes black.
function recover(scores,w,h,detail,peak){
  const noise=noiseFloor(scores,w,h)
  const r=Math.min(6,Math.max(2,Math.round(Math.min(w,h)/550)))
  extrema(scores,detail,w,h,r,false,true)
  extrema(detail,peak,w,h,r,true,true)
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
    const base=noise[i],s=scores[i]
    detail[i]=0
    if(s<=base || peak[i]<base+9)continue
    let value=s-base
    if(s<95){
      // A genuine fine line has neighbours along at least one direction.
      // Limit speckle amplification without blurring across stroke edges.
      const left=x>0?1:0,right=x+1<w?1:0,up=y>0?w:0,down=y+1<h?w:0
      const along=Math.max(
        scores[i-left]+scores[i+right],scores[i-up]+scores[i+down],
        scores[i-up-left]+scores[i+down+right],scores[i-up+right]+scores[i+down-left]
      )*.5-base
      if(along<2 && value<20)continue
      if(along<value*.6)value*=Math.min(1,Math.max(0,along/value+.38+value/120))
    }
    const range=Math.max(17,peak[i]-base)
    detail[i]=Math.min(255,Math.round(255*value/range))
  }
  return detail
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
  return {scores:tmp,detail:recover(tmp,w,h,gray,paper)}
}

self.onmessage=({data:{width,height,pixels}})=>{
  const {scores,detail}=analyze(pixels,width,height)
  self.postMessage({scores,detail},[scores.buffer,detail.buffer])
}
