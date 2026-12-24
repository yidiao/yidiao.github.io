import {icon} from './icons.js'
const $ = id => document.getElementById(id)
for(const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon)
if (/Mac/.test(navigator.platform)) $('mod').textContent = '⌘'
function theme(dark) {
  document.documentElement.classList.toggle('dark',dark)
  $('theme').innerHTML = icon(dark?'sun':'moon')
  $('theme').ariaLabel = $('theme').title = dark?'切换浅色模式':'切换深色模式'
  try { localStorage.setItem('appearance',dark?'dark':'light') } catch {}
}
try {theme(localStorage.getItem('appearance')==='dark')} catch {}
$('theme').onclick = () => theme(!document.documentElement.classList.contains('dark'))
$('faq').onclick = $('help').onclick = () => $('guide').showModal()
$('close').onclick = () => $('guide').close()

const sections = {
  home:['你好，我是 Yidiao','这里收录我的项目和日常自用的小工具。'],
  projects:['项目','从一个需求出发，把常用的功能做成随时能打开的网页。'],
  about:['关于我','我是 Yidiao。这个个人站用来记录项目经历，也分享自己做的在线工具。']
}
function route(){
  const view = Object.hasOwn(sections,location.hash.slice(1)) ? location.hash.slice(1) : 'tools'
  for(const a of document.querySelectorAll('nav a')){
    if(a.hash==='#'+view) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  $('tools').hidden = view !== 'tools'
  $('info').hidden = view === 'tools'
  document.title = (sections[view]?.[0] || '图片转文字 PDF') + ' · Yidiao'
  if(view!=='tools'){
    const [title,desc] = sections[view]
    $('info').innerHTML = `<h1>${title}</h1><p>${desc}</p>`+(view==='about'?
      '<a class="btn yellow" href="https://github.com/yidiao" target="_blank" rel="noopener noreferrer">访问 GitHub ↗</a>':
      '<a href="#tools" class="panel"><img src="./scanner.svg" alt=""><div><h2>图片转文字 PDF ↗</h2><p>用浏览器本地 OCR 识别中文和英文，合并多张图片，导出可搜索的 PDF 或纯文本。</p></div></a>')
  }
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
route()

let pages = [], job, result, current=0, scan=false, exporting=false
function notice(msg=''){
  $('notice').textContent = msg
  $('notice').hidden = !msg
}
function reset(){
  result = null
  $('text').value=''
  current=0
  $('copy').innerHTML=icon('copy')+'复制全部文字'
  notice()
  render()
}
function render(){
  const n = pages.length
  $('drop').hidden = n>0
  $('queue').hidden = !n || !!job || !!result
  $('result').hidden = !result
  $('working').hidden = !job
  $('paste').hidden = n>0
  $('heading').textContent = result?'识别结果':'导入图片'
  $('count').textContent = n ? n+' 张':''
  $('clear').hidden = !n || !!job
  $('options').disabled = !!job || exporting
  $('lang').disabled=$('plain').disabled=$('scan').disabled=!!result
  $('source').inert=exporting
  updateDownload()
  $('pages').replaceChildren()
  pages.forEach(({file,url,angle},index)=>{
    const row = document.createElement('div')
    row.className='row'
    row.innerHTML='<span></span><img alt=""><span class="filename"></span><div class="actions"></div>'
    row.children[0].textContent=index+1
    row.children[1].src=url
    row.children[1].style.transform='rotate('+angle+'deg)'
    row.children[2].textContent=row.title=file.name
    for(const [key,label] of [['up','上移'],['down','下移'],['rotate','顺时针旋转'],['x','移除']]){
      const button=document.createElement('button')
      button.title=button.ariaLabel=label
      button.innerHTML=icon(key)
      button.disabled=(key==='up' && index===0)||(key==='down' && index===n-1)
      button.onclick=()=>{
        if(job) return
        if(key==='x') URL.revokeObjectURL(pages.splice(index,1)[0].url)
        else if(key==='rotate') pages[index].angle=(angle+90)%360
        else {
          const other=index+(key==='up'?-1:1)
          ;[pages[index],pages[other]]=[pages[other],pages[index]]
        }
        reset()
      }
      row.lastElementChild.append(button)
    }
    $('pages').append(row)
  })
}
$('drop').onclick=$('add').onclick=()=>$('file').click()
function add(files){
  if(job || exporting || !files.length) return
  if(result && !leaveEditor())return
  const allowed=[...files].filter(f=>/^image\/(png|jpeg|webp|bmp)$/i.test(f.type))
  for(const file of allowed) pages.push({file,url:URL.createObjectURL(file),angle:0})
  if(allowed.length) reset()
  if(allowed.length<files.length) notice('已跳过不支持的文件。请选择 JPG、PNG、WebP 或 BMP 图片。')
}
$('file').onchange=e=>{add(e.target.files);e.target.value=''}
document.addEventListener('paste',e=>{if(!$('tools').hidden) add(e.clipboardData.files)})
window.ondragover=e=>{
  e.preventDefault()
  if(!job && !$('tools').hidden) $('source').classList.add('drag')
}
window.ondragleave=e=>{if(!e.relatedTarget)$('source').classList.remove('drag')}
window.ondrop=e=>{
  e.preventDefault()
  $('source').classList.remove('drag')
  if(!$('tools').hidden) add(e.dataTransfer.files)
}
$('clear').onclick=()=>{
  pages.forEach(p=>URL.revokeObjectURL(p.url))
  pages=[]
  reset()
}
$('back').onclick=()=>{if(leaveEditor())reset()}
function leaveEditor(){
  return !result?.some(item=>item.edited) || confirm('返回图片会丢失已修改的文字。确定继续吗？')
}
function setMode(original){
  scan=original
  $('plain').ariaPressed=String(!scan)
  $('scan').ariaPressed=String(scan)
  $('size').options[0].hidden=$('size').options[0].disabled=!scan
  $('size').value=scan?'auto':'a4'
}
$('plain').onclick=()=>setMode(false)
$('scan').onclick=()=>setMode(true)
$('merge').onclick=()=>{
  $('merge').ariaChecked=String($('merge').ariaChecked!=='true')
  updateDownload()
}
const merged=()=>pages.length===1 || $('merge').ariaChecked==='true'
const allText=()=>result.map(item=>item.text).join('\n\n')
function updateDownload(){
  const empty=result?.flatMap((item,i)=>item.text.trim()?[]:[i+1]) || []
  $('convert').disabled=!!job || exporting || (!scan && empty.length>0)
  const type=merged()?(scan?'原图 PDF':'纯文字 PDF'):'ZIP'
  $('convert').innerHTML = exporting?'正在生成文件…':result?icon('download')+'下载'+type:icon('scan')+(job?'正在识别…':'开始识别')
  if(!result)return
  $('copy').disabled=$('saveText').disabled=empty.length===result.length
  if(empty.length){
    notice('第 '+empty.join('、')+' 张没有文字。'+(scan?'这些页面只能显示原图。':'请补充文字，或返回检查图片方向和识别语言，移除空白页后重试。'))
  }else notice()
}
function showPage(index){
  current=index
  $('summary').textContent='第 '+(index+1)+' / '+result.length+' 张'
  $('prev').hidden=$('next').hidden=result.length===1
  $('prev').disabled=index===0
  $('next').disabled=index===result.length-1
  $('text').readOnly=scan
  $('text').value=result[index].text
  $('text').placeholder=scan?'未识别到文字':'未识别到文字，可在此补充正文。'
  $('hint').textContent=scan?'PDF 将保留原图，下方为可搜索的文字层。':'可直接修改下方文字。PDF 只包含校对后的正文。'
}
$('prev').onclick=()=>showPage(current-1)
$('next').onclick=()=>showPage(current+1)
$('text').oninput=()=>{
  result[current].text=$('text').value
  result[current].edited=true
  $('copy').innerHTML=icon('copy')+'复制全部文字'
  updateDownload()
}
function download(data,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(data)
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(allText())
    $('copy').textContent='已复制'
  }catch{
    $('text').select()
    notice('当前页文字已选中，请手动复制。也可以保存全部文字为 TXT。')
  }
}
$('saveText').onclick=()=>download(new Blob(['\ufeff',allText()],{type:'text/plain;charset=utf-8'}),'识别文字.txt')
function progress(stage,percent){
  $('stage').textContent=stage
  document.querySelector('progress').value=percent
  $('percent').textContent=Math.round(percent)+'%'
}
$('stop').onclick=()=>{
  job?.abort()
  job=null
  reset()
}
$('convert').onclick=async()=>{
  if(job || exporting) return
  if(result){
    exporting=true
    render()
    let errorMessage
    try {
      const {exportPDF}=await import('./convert.js')
      const blob=await exportPDF(result,$('size').value,merged(),scan)
      const title=pages.length===1?pages[0].file.name.replace(/\.[^.]*$/,''):'扫描文档'
      download(blob,title+(scan?'-原图':'-文字')+(merged()?'.pdf':'.zip'))
    }catch(error){
      console.error(error)
      errorMessage=error.userMessage || '生成文件失败，已保留识别结果。请重试或保存 TXT。'
    }finally{
      exporting=false
      render()
      if(errorMessage)notice(errorMessage)
    }
    return
  }
  if(!pages.length) return $('file').click()
  job = new AbortController()
  const {signal}=job
  reset()
  progress('加载本地识别引擎…',1)
  try {
    const {recognize} = await import('./convert.js')
    signal.throwIfAborted()
    const output=await recognize(pages,$('lang').value,scan,signal,progress)
    signal.throwIfAborted()
    result=output
    showPage(0)
    if(innerWidth<761)$('source').scrollIntoView({block:'start'})
  }catch(error){
    if(signal.aborted) return
    console.error(error)
    notice(error.userMessage || '转换未完成。请检查网络和可用内存，或尝试减少图片数量后重试。')
  }finally{
    if(!signal.aborted){job=null;render()}
  }
}
render()
