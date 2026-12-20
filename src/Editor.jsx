import React,{useRef,useState} from 'react'
import {ChevronDown,ChevronUp,Plus,Camera,Eye,EyeOff,GripVertical,Trash2,ArrowUp,ArrowDown,Check,RotateCcw,UserRound,PenLine} from 'lucide-react'
import {fields,types,defaults,fonts,themes,entry,section,reorder} from './data'
import {icons} from './Paper'
import {readPhoto} from './import'

export function Btn({icon:Icon,label,size=17,...props}){
  return <button title={label} aria-label={label} className="icon" {...props}><Icon size={size}/></button>
}
function Field({label,value,change,placeholder,...props}){
  return <label>{label}<input maxLength="100" value={value} placeholder={placeholder||'请输入'+label}
    onChange={e=>change(e.target.value)} {...props}/></label>
}
function Basic({basic:b,update,notify}){
  const [more,setMore]=useState(false)
  const photo=useRef(null)
  const field=k=><Field key={k} label={fields[k]} value={b[k]||''} change={v=>update({...b,[k]:v})}/>
  return <div className="basic-form">
    <div className="primary-fields">
      <div>{field('name')}{field('role')}</div>
      <div className="photo">
        <button className="face" title="更换证件照" onClick={()=>photo.current.click()}>
          {b.photo?<img src={b.photo} alt="证件照"/>:<UserRound size={34}/>}
          <span><Camera size={15}/>{b.photo?'更换':'上传'}</span>
        </button>
        {b.photo&&<Btn icon={Trash2} label="移除照片" size={15} onClick={()=>update({...b,photo:''})}/>}
        <input hidden type="file" accept="image/png,image/jpeg,image/webp" ref={photo} onChange={async e=>{
          const file=e.target.files[0]
          e.target.value=''
          if(!file)return
          try{update({...b,photo:await readPhoto(file)})}catch{notify('请选择 12 MB 以内的有效照片')}
        }}/>
      </div>
    </div>
    <div className="grid">{Object.keys(fields).slice(2,more?undefined:6).map(field)}</div>
    <button className="link" onClick={()=>setMore(!more)}>{more?<ChevronUp size={16}/>:<Plus size={16}/>}{more?'收起更多信息':'添加更多信息'}</button>
  </div>
}
function Items({s,update,remove}){
  const [,title,role]=types[s.type]
  function edit(id,patch){update({items:s.items.map(i=>i.id===id?{...i,...patch}:i)})}
  return <div className="items">
    <div className="row">
      <Field label="模块名称" value={s.name} maxLength="40" change={name=>update({name})}/>
      <Btn icon={Trash2} label="移除模块" onClick={remove}/>
    </div>
    {s.items.map((item,i)=><div className="item" key={item.id}>
      <div className="row">
        <strong>第 {i+1} 条</strong>
        <Btn icon={ArrowUp} label="上移条目" disabled={!i} onClick={()=>update({items:reorder(s.items,i,i-1)})}/>
        <Btn icon={ArrowDown} label="下移条目" disabled={i===s.items.length-1} onClick={()=>update({items:reorder(s.items,i,i+1)})}/>
        <Btn icon={Trash2} label="移除条目" onClick={()=>update({items:s.items.filter(v=>v!==item)})}/>
      </div>
      {title&&<>
        <Field label={title} value={item.title} change={title=>edit(item.id,{title})}/>
        <div className="grid">
          <Field label={role} value={item.role} change={role=>edit(item.id,{role})}/>
          <Field label="起止时间" placeholder="2024.09 - 至今" value={item.period} change={period=>edit(item.id,{period})}/>
        </div>
      </>}
      <label>详细描述<textarea rows={6} maxLength={60000} value={item.text} placeholder="输入内容，换行分段" onChange={e=>edit(item.id,{text:e.target.value})}/></label>
    </div>)}
    <button className="add-item" onClick={()=>update({items:[...s.items,entry()]})}><Plus size={16}/>添加一条</button>
  </div>
}
export function Content({doc,change,open,select,notify}){
  const [adding,setAdding]=useState(false)
  const [drag,setDrag]=useState(null)
  const sections=doc.sections
  function move(i,j){if(i!==null&&i!==j)change({sections:reorder(sections,i,j)})}
  return <>
    <div className="panel-title"><h2>简历内容</h2><button className="link" onClick={()=>setAdding(!adding)}><Plus size={17}/>添加模块</button></div>
    {adding&&<div className="module-picker">{Object.entries(types).map(([k,[name]])=>
      <button key={k} onClick={()=>{
        const item=section(k)
        change({sections:[...sections,item]})
        setAdding(false)
        select(item.id)
      }}>{name}</button>)}</div>}
    {[{name:'基本信息',type:'basic',id:'basic'},...sections].map((s,index)=>{
      const active=open===s.id,Icon=icons[s.type],i=index-1
      const update=patch=>change({sections:sections.map(m=>m===s?{...s,...patch}:m)})
      const Chevron=active?ChevronUp:ChevronDown
      return <section key={s.id} id={'edit-'+s.id} className={'module '+(active?'active ':'')+(s.hidden?'muted':'')}
        onDragOver={e=>{if(index&&drag!==null)e.preventDefault()}} onDrop={e=>{if(index){e.preventDefault();move(drag,i);setDrag(null)}}}>
        <div className="module-title">
          <button className="expand" aria-expanded={active} onClick={()=>select(active?null:s.id)}>
            <Icon size={19}/>{s.name||'未命名模块'}
          </button>
          {!!index&&<>
            <button className="icon handle" title="拖动排序，或用方向键调整" draggable
              onDragStart={e=>{setDrag(i);e.dataTransfer.setData('text/plain',s.id)}} onDragEnd={()=>setDrag(null)}
              onKeyDown={e=>{if(e.key==='ArrowUp'&&i>0)move(i,i-1);if(e.key==='ArrowDown'&&i<sections.length-1)move(i,i+1)}}>
              <GripVertical size={17}/>
            </button>
            {active&&<>
              <Btn icon={ArrowUp} label="上移模块" disabled={!i} onClick={()=>move(i,i-1)}/>
              <Btn icon={ArrowDown} label="下移模块" disabled={i===sections.length-1} onClick={()=>move(i,i+1)}/>
            </>}
            <Btn icon={s.hidden?EyeOff:Eye} label={s.hidden?'显示模块':'隐藏模块'} onClick={()=>update({hidden:!s.hidden})}/>
          </>}
          <Btn icon={Chevron} label={active?'收起':'展开'} onClick={()=>select(active?null:s.id)}/>
        </div>
        {active&&(index?<Items s={s} update={update} remove={()=>{change({sections:sections.filter(v=>v!==s)});select(null);notify('模块已移除，可从顶部撤销')}}/>:
          <Basic basic={doc.basic} update={basic=>change({basic})} notify={notify}/>)}
      </section>
    })}
  </>
}
export function Templates({style,update}){
  return <><div className="panel-title"><h2>简历模板</h2></div>
    <div className="templates">{Object.entries(themes).map(([k,title])=>
      <button key={k} className={style.theme===k?'chosen':''} onClick={()=>update({theme:k})}>
        <div className={'mini '+k} style={{'--ink':style.color}}>
          <header><b>林知夏</b><small>求职意向 · 产品经理</small></header>
          {['教育背景','工作经历','项目经历'].map(label=><div key={label}><b>{label}</b><p/><p/><p/></div>)}
        </div>
        {title}{style.theme===k&&<Check size={16}/>}
      </button>)}</div></>
}
export function Styles({style,update}){
  return <><div className="panel-title"><h2>排版样式</h2><button className="link" onClick={()=>update({...defaults,theme:style.theme})}><RotateCcw size={15}/>恢复默认</button></div>
    <div className="settings">
      <h3>主题色</h3>
      <div className="colors">
        {['#106454','#244459','#265bae','#7454a1','#ab4144','#985422','#242629'].map(color=>
          <button key={color} title={color} style={{background:color}} onClick={()=>update({color})}>{style.color===color&&<Check size={16}/>}</button>)}
        <label title="自定义颜色"><PenLine size={15}/><input type="color" value={style.color} onChange={e=>update({color:e.target.value})}/></label>
      </div>
      <label>简历字体<select value={style.font} onChange={e=>update({font:Number(e.target.value)})}>{fonts.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
      {[['size','正文字号',12,19,1],['line','行高',1.2,2.3,0.1],['gap','模块间距',10,42,1],['margin','左右边距',24,70,1]].map(([k,name,min,max,step])=>
        <label key={k}><span>{name}<b>{style[k]}{k==='line'?' 倍':' px'}</b></span>
          <input type="range" min={min} max={max} step={step} value={style[k]} onChange={e=>update({[k]:Number(e.target.value)})}/></label>)}
    </div>
  </>
}
