import React, {useLayoutEffect,useRef,useState} from 'react'
import {GraduationCap,BriefcaseBusiness,FolderOpen,Layers,UserRound,Medal,Award,School,FileText,Phone,Mail,MapPin,Globe} from 'lucide-react'
import {fields,fonts} from './data'

export const icons={basic:UserRound,education:GraduationCap,work:BriefcaseBusiness,project:FolderOpen,skills:Layers,summary:UserRound,intern:BriefcaseBusiness,awards:Medal,cert:Award,campus:School,custom:FileText}
const contacts={phone:Phone,email:Mail,city:MapPin,experience:BriefcaseBusiness,website:Globe}
export const width=794, height=1122

function Header({b}){
  return <div className="banner">
    <svg className="waves" viewBox="0 0 794 200" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({length:30},(_,i)=><path key={i} d={`M ${220+i*10} 245 C ${510+i*5} ${110-i*6} ${550+i*4} ${290-i*12} 820 ${-60+i*6}`}/>)}
    </svg>
    <div className="identity">
      {b.name&&<h1>{b.name}</h1>}
      {b.role&&<div className="position">求职意向：{b.role}</div>}
      <div className="contacts">
        {Object.entries(fields).map(([k,label])=>{
          if(!b[k]||k==='name'||k==='role')return null
          const Icon=contacts[k]
          return <span key={k}>{Icon?<Icon size={16}/>:label+'：'}{b[k]}{k==='experience'&&!b[k].includes('经验')?'工作经验':''}</span>
        })}
      </div>
    </div>
    {b.photo&&<img src={b.photo} alt="简历证件照"/>}
  </div>
}
function rowsFor(doc){
  const rows=[]
  if(Object.values(doc.basic).some(Boolean))rows.push({id:'basic',content:<Header b={doc.basic}/>})
  for(const s of doc.sections){
    if(s.hidden)continue
    const items=s.items.filter(i=>i.title||i.role||i.period||i.text.trim())
    if(!items.length)continue
    const Icon=icons[s.type],id=s.id
    rows.push({id,keep:true,content:<div className="section-title"><i><Icon size={19}/></i>{s.name||'未命名模块'}</div>})
    items.forEach((item,index)=>{
      if(item.title||item.role||item.period)rows.push({id,keep:!!item.text.trim(),content:
        <div className={'job '+(index?'next':'')}><strong>{item.title}</strong><b>{item.role}</b><time>{item.period}</time></div>})
      const bullet=['work','intern','project','skills','campus'].includes(s.type)
      item.text.split('\n').filter(t=>t.trim()).forEach(t=>rows.push({id,paragraph:true,content:
        <div className={bullet?'paragraph bullet':'paragraph'}>{bullet?t.replace(/^[•·-]\s*/,''):t}</div>}))
    })
  }
  return rows
}

// Measure at full A4 width. A wrapped paragraph may break only between lines.
function paginate(nodes,rows,lineHeight){
  const pages=[[]],sizes=Array.from(nodes,n=>n.getBoundingClientRect().height)
  let left=height-36
  function next(){pages.push([]);left=height-72}
  function add(index,h,offset=0){
    pages.at(-1).push({index,h,offset})
    left-=h
  }
  rows.forEach((row,i)=>{
    let h=sizes[i],needed=h
    for(let j=i;rows[j]?.keep&&sizes[j+1];j++){
      needed+=rows[j+1].paragraph?Math.min(sizes[j+1],lineHeight*2):sizes[j+1]
    }
    if(needed>left && pages.at(-1).length && (!row.paragraph||left<lineHeight*2))next()
    let offset=0
    while(h>left+0.01){
      const part=row.paragraph?Math.floor(left/lineHeight)*lineHeight:left
      if(part>0)add(i,part,offset)
      offset+=part
      h-=part
      next()
    }
    add(i,h,offset)
  })
  return pages
}
export function Paper({doc,zoom,onEdit,onCount}){
  const measure=useRef(null)
  const [pages,setPages]=useState([[]])
  const rows=rowsFor(doc)
  const s=doc.style
  const style={'--ink':s.color,'--gap':s.gap+'px','--pad':s.margin+'px',fontSize:s.size,
    fontFamily:s.font?fonts[s.font]+', sans-serif':undefined,'--leading':Math.round(s.line*s.size)+'px'}
  useLayoutEffect(()=>{
    const pages=paginate(measure.current.children,rows,Math.round(s.line*s.size))
    setPages(pages)
    onCount(pages.length)
  },[doc])
  return <div className={'pages '+s.theme} style={style}>
    <div className="measure" aria-hidden ref={measure}>{rows.map((row,i)=><div key={i}>{row.content}</div>)}</div>
    {pages.map((page,p)=><div className="frame" key={p} style={{width:width*zoom,height:height*zoom}}>
      <article className="paper" style={{transform:'scale('+zoom+')',paddingTop:p||rows[0]?.id!=='basic'?36:0}}>
        {page.map(({index,h,offset})=>{
          const row=rows[index]
          if(!row)return null
          return <div key={index} style={{height:h,overflow:'hidden'}} className={onEdit?'editable':''}
            onClick={()=>onEdit?.(row.id)}><div style={{marginTop:-offset}}>{row.content}</div></div>
        })}
        {!rows.length&&<div className="empty">在左侧填写内容，即可生成简历</div>}
      </article>
    </div>)}
  </div>
}
