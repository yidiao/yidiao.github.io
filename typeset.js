import fontkit from '@pdf-lib/fontkit'
import {PageSizes} from 'pdf-lib'

const assets = new Map()
async function resource(name){
  if(!assets.has(name)){
    const loading=fetch(new URL('./ocr/'+name,document.baseURI)).then(async response=>{
      if(!response.ok)throw Error('Missing '+name)
      return name.endsWith('.json') ? response.json() : new Uint8Array(await response.arrayBuffer())
    }).catch(error=>{
      assets.delete(name)
      throw Object.assign(error,{userMessage:'正文字体加载失败。请检查网络后重新下载，已校对的文字仍在。'})
    })
    assets.set(name,loading)
  }
  return assets.get(name)
}

async function prepareFonts(doc,text){
  doc.registerFontkit(fontkit)
  async function embed(name){
    return doc.embedFont(await resource(name+'.ttf'),{subset:true,features:{liga:false,kern:false}})
  }
  const main=await embed('body')
  const common=new Set(main.getCharacterSet())
  const fonts=new Map(), unsupported=[]
  const missing=[...new Set(text)].filter(c=>c!=='\n' && !common.has(c.codePointAt(0)))
  if(missing.length){
    const ranges=await resource('ranges.json')
    const extra=new Map()
    for(const c of missing){
      const id=ranges[c.codePointAt(0)]
      if(!id){unsupported.push(c); continue}
      if(!extra.has(id))extra.set(id,embed('extra-'+id))
    }
    await Promise.all(extra.values())
    for(const c of missing)fonts.set(c,await extra.get(ranges[c.codePointAt(0)]))
  }
  if(unsupported.length){
    const symbols=unsupported.slice(0,8).join(' ')
    throw Object.assign(Error('Missing glyphs'),{userMessage:'字体不支持这些字符「'+symbols+'」，请在识别结果中改写或删除后再下载，也可以直接保存 TXT。'})
  }
  return c=>fonts.get(c) || main
}

// Construct a new document exclusively from the edited Unicode text.
// Each source starts on a new sheet. A long source can span multiple sheets.
export async function renderText(doc,texts,size){
  const [width,height]=size==='letter'?PageSizes.Letter:PageSizes.A4
  const margin=52, point=13, leading=23, max=width-margin*2
  const pages=texts.map(text=>text.normalize('NFC').replace(/\r\n?/g,'\n').replace(/\t/g,'    ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u200b\u200e\u200f\ufeff\ufe0f]/g,'').trimEnd())
  const fontFor=await prepareFonts(doc,pages.join('\n'))
  const widths=new Map()
  function measure(c){
    if(!widths.has(c))widths.set(c,fontFor(c).widthOfTextAtSize(c,point))
    return widths.get(c)
  }
  let sheet,y
  function newSheet(){
    sheet=doc.addPage([width,height])
    y=height-margin-point
  }
  function draw(line){
    if(y<margin)newSheet()
    let x=margin
    for(let i=0;i<line.length;){
      const font=fontFor(line[i])
      let run=''
      do {run+=line[i++]} while(i<line.length && fontFor(line[i])===font)
      sheet.drawText(run,{x,y,size:point,font})
      x+=font.widthOfTextAtSize(run,point)
    }
    y-=leading
  }
  for(const text of pages){
    newSheet()
    for(const paragraph of text.split('\n')){
      const chars=Array.from(paragraph.trimEnd())
      if(!chars.length){y-=leading;continue}
      for(let start=0;start<chars.length;){
        let end=start,used=0
        while(end<chars.length && used+measure(chars[end])<=max)used+=measure(chars[end++])
        if(end===start)end++
        if(end<chars.length){
          let cut=end
          while(cut>start && /[a-zA-Z0-9]/.test(chars[cut]) && /[a-zA-Z0-9]/.test(chars[cut-1]))cut--
          if(cut>start)end=cut
          if(end>start+1 && /[，。！？、；：”’）》】]/.test(chars[end]))end--
        }
        draw(chars.slice(start,end))
        start=end
        while(chars[start]===' ')start++
      }
    }
  }
}
