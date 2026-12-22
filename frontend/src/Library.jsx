import React,{useRef,useState} from 'react'
import {Plus,Upload,Copy,Trash2,ArchiveRestore,Download,Search,FileText,StickyNote,ArrowLeft} from 'lucide-react'
import {create,uid} from './data'
import {Btn} from './Editor'
import {readFile} from './import'

function backup(doc){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}))
  link.download=doc.title+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
export function Library({docs,setDocs,choose,notify}){
  const [trash,setTrash]=useState(false)
  const [query,setQuery]=useState('')
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  const input=useRef(null)
  const list=docs.filter(d=>!!d.trash===trash&&[d.title,d.basic.name,d.basic.phone,d.basic.email,d.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>b.updated-a.updated)
  async function load(e){
    const file=e.target.files[0]
    e.target.value=''
    if(!file)return
    setBusy(true)
    try{
      const doc=await readFile(file)
      choose(doc,true)
      notify(file.name.toLowerCase().endsWith('.json')?'已恢复为新简历':'已提取文字，请核对分段和联系方式')
    }catch(error){
      notify(/[一-龥]/.test(error.message)?error.message:'无法解析文件，请检查格式以及是否加密')
    }finally{setBusy(false)}
  }
  function patch(d,values){setDocs(old=>old.map(v=>v.id===d.id?{...v,...values,updated:Date.now()}:v))}
  return <main className="library"><div className="library-inner">
    <div className="row">
      <h2>{trash?'回收站':'我的简历'}</h2>
      <button className="outline" onClick={()=>{setTrash(!trash);setQuery('')}}>{trash?<ArrowLeft/>:<Trash2/>}{trash?'返回列表':'回收站'}</button>
      {!trash&&<>
        <button className="outline" disabled={busy} onClick={()=>input.current.click()}><Upload/>{busy?'导入中':'导入简历'}</button>
        <input type="file" hidden ref={input} accept=".txt,.json,.docx,.pdf" onChange={load}/>
        <button className="primary" onClick={()=>choose(create(),true)}><Plus/>新建简历</button>
      </>}
    </div>
    <p>简历保存到当前账号。可导入 PDF、DOCX、TXT 文字，或使用 JSON 备份恢复完整排版。</p>
    <label className="search"><Search size={18}/><input placeholder="搜索标题、姓名、手机号、邮箱或备注" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {!list.length&&<div className="empty">{query?'没有匹配的简历':trash?'回收站为空':<>
      <FileText className="doc-icon" size={36}/>
      <p>新建一份空白简历，或从示例开始编辑。</p>
      <button className="outline" onClick={()=>choose(create(true),true)}>使用示例简历</button>
    </>}</div>}
    {list.map(d=><div className="file" key={d.id}>
      <div className="row">
        <FileText className="doc-icon" size={24}/>
        <div className="file-name">
          <button disabled={trash} onClick={()=>choose(d)}>{d.title}</button>
          <small>{d.basic.name||'未填写姓名'} · {new Date(d.updated).toLocaleDateString()} 更新 {d.note&&' · '+d.note}</small>
        </div>
        {trash?<button className="outline" onClick={()=>{patch(d,{trash:false});notify('已恢复到我的简历')}}><ArchiveRestore/>恢复</button>:<>
          <Btn icon={StickyNote} label="备注" onClick={()=>setNote(note===d.id?'':d.id)}/>
          <Btn icon={Copy} label="复制" onClick={()=>choose({...d,id:uid(),title:d.title.slice(0,95)+' - 副本',updated:Date.now()},true)}/>
          <Btn icon={Download} label="下载 JSON 备份" onClick={()=>backup(d)}/>
          <Btn icon={Trash2} label="移入回收站" onClick={()=>{patch(d,{trash:true});notify('已移入回收站，可随时恢复')}}/>
          <button className="outline" onClick={()=>choose(d)}>编辑</button>
        </>}
      </div>
      {note===d.id&&!trash&&<input autoFocus placeholder="添加备注，仅自己可见" maxLength="150" value={d.note} onChange={e=>patch(d,{note:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')setNote('')}}/>}
    </div>)}
  </div></main>
}
