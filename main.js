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

let pages = [], job, result
function notice(msg=''){
  $('notice').textContent = msg
  $('notice').hidden = !msg
}
function reset(){
  result = null
  $('text').value=''
  $('copy').innerHTML=icon('copy')+'复制文字'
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
  $('count').textContent = n ? n+' 张':''
  $('clear').hidden = !n || !!job
  $('options').disabled = !!job
  $('convert').disabled = !!job
  $('convert').innerHTML = result ? icon('download')+'下载 '+result.type : icon('scan')+(job?'正在转换…':'开始转换')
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
  if(job || !files.length) return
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
$('back').onclick=$('options').onchange=reset
$('merge').onclick=()=>{
  $('merge').ariaChecked=String($('merge').ariaChecked!=='true')
  reset()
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
    await navigator.clipboard.writeText($('text').value)
    $('copy').textContent='已复制'
  }catch{
    $('text').select()
    notice('文字已选中，请手动复制。')
  }
}
$('saveText').onclick=()=>download(new Blob(['\ufeff',$('text').value],{type:'text/plain;charset=utf-8'}),'识别文字.txt')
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
  if(result) return download(result.blob,result.name)
  if(job) return
  if(!pages.length) return $('file').click()
  job = new AbortController()
  const {signal}=job
  reset()
  progress('加载本地识别引擎…',1)
  try {
    const {convert} = await import('./convert.js')
    signal.throwIfAborted()
    const output=await convert(pages,$('lang').value,$('size').value,$('merge').ariaChecked==='true',signal,progress)
    signal.throwIfAborted()
    result=output
    $('summary').textContent=pages.length+' 页转换完成'
    $('text').value=output.text
    $('text').placeholder='没有识别到文字，仍可下载图片 PDF。'
    $('copy').disabled=$('saveText').disabled=!output.text
    if(output.empty.length)notice('第 '+output.empty.join('、')+' 页未识别到文字，已保留原图。请检查语言和图片方向。')
  }catch(error){
    if(signal.aborted) return
    console.error(error)
    notice(error.userMessage || '转换未完成。请检查网络和可用内存，或尝试减少图片数量后重试。')
  }finally{
    if(!signal.aborted){job=null;render()}
  }
}
render()
