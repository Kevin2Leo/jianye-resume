import React,{useState,useRef,useEffect,useLayoutEffect,useSyncExternalStore} from 'react'
import {createRoot} from 'react-dom/client'
import {FolderOpen,ChevronRight,PenLine,CloudCheck,Undo2,Redo2,Eye,Download,FilePenLine,LayoutTemplate,Palette,CircleHelp,Plus,Minus,Scan,ArrowLeft,X,HardDrive} from 'lucide-react'
import {Content,Templates,Styles,Btn} from './Editor'
import {Library} from './Library'
import {Paper,width} from './Paper'
import {createLibrary} from './resumes'
import './style.css'
import './paper.css'

const store=createLibrary({
  getItem:key=>localStorage.getItem(key),
  setItem:(key,value)=>localStorage.setItem(key,value)
})
window.addEventListener('online',store.sync)

function App(){
  const {docs,status,localSaved,migration,conflict}=useSyncExternalStore(store.subscribe,store.snapshot)
  const setDocs=store.updateDocs
  const [current,setCurrent]=useState(()=>store.snapshot().current??docs.find(d=>!d.trash)?.id)
  const doc=docs.find(d=>d.id===current&&!d.trash)
  const [library,setLibrary]=useState(!doc||!!store.snapshot().library)
  const [mode,setMode]=useState('内容')
  const [open,setOpen]=useState('basic')
  const [preview,setPreview]=useState(false)
  const [rename,setRename]=useState(false)
  const [help,setHelp]=useState(false)
  const [toast,message]=useState('')
  const [count,setCount]=useState(1)
  const [manual,setManual]=useState(null)
  const [fit,setFit]=useState(90)
  const canvas=useRef(),timer=useRef()
  const history=useRef({undo:[],redo:[]})
  const zoom=manual??fit
  function notify(text){
    message(text)
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>message(''),3500)
  }
  useEffect(()=>store.remember(current,library),[current,library])
  useEffect(()=>{
    if(conflict)history.current={undo:[],redo:[]}
  },[conflict])
  useLayoutEffect(()=>{
    if(library||!doc)return
    const observer=new ResizeObserver(([{contentRect:{width:w}}])=>{
      if(w>0)setFit(Math.min(preview?105:95,Math.floor((w-(w<600?28:76))*100/width)))
    })
    observer.observe(canvas.current)
    return ()=>observer.disconnect()
  },[library,preview,!!doc])
  function choose(next,add=false){
    if(add)setDocs(old=>[next,...old])
    setCurrent(next.id)
    setLibrary(false)
    history.current={undo:[],redo:[]}
    setMode('内容')
    setOpen('basic')
    setManual(null)
    setPreview(false)
  }
  function replace(next){
    setDocs(old=>old.map(d=>d.id===doc.id?{...next,updated:Date.now()}:d))
  }
  function change(patch){
    const h=history.current
    h.undo=[...h.undo.slice(-59),doc]
    h.redo=[]
    replace({...doc,...patch})
  }
  function step(back){
    const {undo,redo}=history.current
    const prev=(back?undo:redo).pop()
    if(!prev)return
    if(back)redo.push(doc)
    else undo.push(doc)
    replace(prev)
  }
  useEffect(()=>{
    function keys(e){
      if(e.key==='Escape'){setHelp(false);setPreview(false)}
      if(!doc||library||e.isComposing||!e.ctrlKey&&!e.metaKey||['INPUT','TEXTAREA'].includes(e.target.tagName))return
      if(['z','y'].includes(e.key.toLowerCase())){
        e.preventDefault()
        step(e.key.toLowerCase()==='z'&&!e.shiftKey)
      }
    }
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  })
  function select(id){
    setMode('内容')
    setOpen(id)
    if(id)requestAnimationFrame(()=>document.getElementById('edit-'+id)?.scrollIntoView({block:'nearest',behavior:'smooth'}))
  }
  function print(){
    const title=document.title
    document.title=doc.title
    window.print()
    document.title=title
  }
  const update=patch=>change({style:{...doc.style,...patch}})
  const syncStatus=<div className={'sync-status '+(status==='已同步'?'synced':'')} role="status">
    {migration?<button onClick={store.migrate}><HardDrive size={15}/>旧版简历仅在本机 · 同步到后端</button>:
      <button disabled={!status.includes('重试')&&!status.includes('异常')} onClick={store.sync}>
        {status==='已同步'?<CloudCheck size={15}/>:<HardDrive size={15}/>}{status}
      </button>}
  </div>
  return <>
    <header className="top">
      <button className="logo" onClick={()=>setLibrary(true)}><img src="/logo.svg" alt=""/>简页</button>
      <span className="divider"/>
      <button className="library-link" onClick={()=>setLibrary(true)}><FolderOpen size={17}/>我的简历</button>
      {!library&&doc&&<>
        <ChevronRight size={15} className="crumb"/>
        {rename?<input className="rename" autoFocus maxLength={100} defaultValue={doc.title}
          onFocus={e=>e.target.select()} onBlur={e=>{setRename(false);const title=e.target.value.trim();if(title&&title!==doc.title)change({title})}}
          onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.target.blur();if(e.key==='Escape')setRename(false)}}/>:
          <button className="doc-title" onClick={()=>setRename(true)}><strong>{doc.title}</strong><PenLine size={15}/></button>}
        <span className="space"/>
        {syncStatus}
        <div className="history">
          <Btn label="撤销" icon={Undo2} size={18} disabled={!history.current.undo.length} onClick={()=>step(true)}/>
          <Btn label="重做" icon={Redo2} size={18} disabled={!history.current.redo.length} onClick={()=>step(false)}/>
        </div>
        <span className="divider"/>
        <button className="outline" onClick={()=>{setPreview(!preview);setManual(null)}}>{preview?<><ArrowLeft/>返回编辑</>:<><Eye/>预览</>}</button>
        <button className="primary" onClick={print} title="打开打印窗口，选择另存为 PDF"><Download/>导出 PDF</button>
      </>}
      {(library||!doc)&&<><span className="space"/>{syncStatus}</>}
      {library&&doc&&<button className="outline" onClick={()=>setLibrary(false)}>返回编辑</button>}
    </header>
    {!localSaved&&<div className="warning">浏览器无法保存离线副本，请检查存储空间并下载 JSON 备份。</div>}
    {conflict&&<div className="toast">其他窗口已修改简历，本次编辑已保留为冲突副本。<button onClick={()=>{store.acknowledge();setLibrary(true)}}>查看简历</button></div>}
    {library||!doc?<Library {...{docs,setDocs,choose,notify}}/>:
    <main className={'workspace '+(preview?'preview':'')}>
      {!preview&&<>
        <nav>
          {[['内容',FilePenLine],['模板',LayoutTemplate],['样式',Palette]].map(([t,Icon])=>
            <button className={mode===t?'selected':''} key={t} onClick={()=>setMode(t)}><Icon size={22}/>{t}</button>)}
          <button className="help" onClick={()=>setHelp(true)}><CircleHelp size={20}/>帮助</button>
        </nav>
        <aside key={mode}>
          {mode==='内容'?<Content {...{doc,change,open,select,notify}}/>:mode==='模板'?<Templates style={doc.style} update={update}/>:<Styles style={doc.style} update={update}/>}
        </aside>
      </>}
      <div className="canvas" ref={canvas}>
        <div className="tools" style={{maxWidth:width*fit/100}}>
          <span className="live"><i/>实时预览</span><span className="page-count">A4 · 共 {count} 页</span>
          <div className="zoom">
            <Btn label="缩小" icon={Minus} disabled={zoom<=25} onClick={()=>setManual(Math.max(25,zoom-5))}/>
            <button onClick={()=>setManual(null)} title="恢复默认缩放">{zoom}%</button>
            <Btn label="放大" icon={Plus} disabled={zoom>=160} onClick={()=>setManual(Math.min(160,zoom+5))}/>
            <span className="divider"/>
            <Btn label="适应宽度" icon={Scan} onClick={()=>setManual(null)}/>
          </div>
        </div>
        <div className="scroll">
          <Paper doc={doc} onCount={setCount} zoom={zoom/100} onEdit={preview?null:select}/>
        </div>
      </div>
    </main>}
    {help&&<div className="overlay" onClick={()=>setHelp(false)}><div className="dialog" onClick={e=>e.stopPropagation()}>
      <div className="row"><h2>使用帮助</h2><Btn icon={X} label="关闭" onClick={()=>setHelp(false)}/></div>
      <h3>编辑与排版</h3><p>从「我的简历」新建空白简历，或直接改写示例。点击预览中的段落可定位表单。拖动六点手柄调整模块顺序，点击眼睛隐藏模块。空模块自动略过。</p>
      <h3>导出 PDF</h3><p>点击「导出 PDF」，在打印窗口选择「另存为 PDF」，纸张选 A4，缩放选 100%，关闭页眉页脚。若颜色缺失，请开启背景图形。</p>
      <h3><HardDrive size={16}/> 保存与备份</h3><p>简历自动同步到后端，断线时暂存在浏览器。旧版数据需点击「同步到后端」。当前使用浏览器 Cookie 识别工作区，清除网站数据前请在「我的简历」中下载 JSON 备份。</p>
    </div></div>}
    {toast&&<div className="toast" role="status">{toast}</div>}
  </>
}
const root=createRoot(document.getElementById('root'))
root.render(<div className="empty">正在打开简历…</div>)
store.sync().then(()=>root.render(<App/>))
