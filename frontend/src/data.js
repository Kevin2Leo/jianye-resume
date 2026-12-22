export const uid = () => crypto.randomUUID()
export const fields = {
  name: '姓名', role: '求职意向', phone: '手机号码', email: '电子邮箱',
  city: '所在城市', experience: '工作年限', age: '年龄', website: '个人主页',
  school: '最高学历', salary: '期望薪资', status: '求职状态', wechat: '微信号'
}
export const types = {
  education: ['教育背景', '学校名称', '专业 / 学历'],
  work: ['工作经历', '公司名称', '职位'],
  project: ['项目经历', '项目名称', '担任角色'],
  skills: ['专业技能'], summary: ['自我评价'],
  intern: ['实习经历', '公司名称', '职位'], awards: ['荣誉奖项'], cert: ['资格证书'],
  campus: ['校园经历', '组织名称', '职务'], custom: ['自定义模块']
}
export const themes = {wave:'青岚商务', line:'极简线条', block:'经典色块', center:'雅致居中'}
export const fonts = ['默认黑体','宋体','楷体','微软雅黑']
export const defaults = {theme:'wave', color:'#106454', font:0, size:15, gap:26, line:1.8, margin:44}
export const entry = (title='',role='',period='',text='') => ({id:uid(),title,role,period,text})
export const section = (type,items=[entry()],name=types[type][0]) => ({id:uid(),type,name,items,hidden:false})
export function create(sample=false) {
  const basic = sample ? {
    name:'林知夏', role:'产品经理', phone:'138 0013 8000', email:'linzx@example.com',
    city:'上海', experience:'5年', photo:'/sample.png'
  } : {name:'',role:'',phone:'',email:'',city:'',experience:'',photo:''}
  const sections = sample ? [
    section('education',[entry('浙江大学','信息管理与信息系统 · 本科','2016.09 - 2020.06','主修课程：管理学、数据结构、数据库原理、用户研究与交互设计等。')]),
    section('work',[
      entry('上海云帆科技有限公司','高级产品经理','2023.03 - 至今',
        '负责企业协作平台的产品规划与迭代，主导需求调研、原型设计及上线验收。\n搭建用户行为分析体系，通过转化漏斗定位关键流失节点，新用户激活率提升 28%。\n协同设计、研发与运营团队完成 12 个版本交付，核心功能使用率提升 35%。'),
      entry('杭州星途网络科技有限公司','产品经理','2020.07 - 2023.02',
        '负责移动端用户增长与会员体系建设，推动注册、留存及付费路径优化。\n基于用户访谈与 A/B 测试重构新手引导流程，次日留存率提升 16%。')
    ]),
    section('project',[entry('智能数据分析平台','产品负责人','2024.03 - 2024.10',
      '从 0 到 1 搭建自助分析平台，支持多维度数据查询、可视化报表与自动订阅。\n访谈 6 个业务部门，梳理 30 余项核心指标，将日常取数时间从 2 小时缩短至 15 分钟。')]),
    section('skills',[entry('','','','熟练使用 Figma、Axure、XMind 等工具，能独立完成高保真原型及需求文档。\n熟悉 SQL 与 Tableau，具备用户行为分析、指标体系搭建及实验设计经验。')]),
    section('summary',[entry('','','','关注真实的用户需求，善于把复杂问题拆解成可验证的产品方案。有跨团队协作和推动项目落地的经验。')])
  ] : ['education','work','project','skills','summary'].map(k=>section(k))
  return {id:uid(), title:sample?'产品经理简历':'未命名简历',note:'',basic,sections,style:{...defaults},updated:Date.now()}
}
export function reorder(arr,from,to) {
  const copy=arr.slice()
  copy.splice(to,0,...copy.splice(from,1))
  return copy
}
export function parseBackup(raw) {
  const {basic,sections,style,title,note}=JSON.parse(raw)
  const invalid=()=>{throw new Error('备份格式不正确，请选择简页导出的 JSON 文件')}
  function str(v,max=60000) {
    if(typeof v!=='string'||v.length>max)invalid()
    return v
  }
  if(!Array.isArray(sections)||!basic||!style||!Object.hasOwn(themes,style.theme)||
    !/^#[a-f0-9]{6}$/i.test(style.color)||!Number.isInteger(style.font)||!fonts[style.font]) invalid()
  const cv=create()
  for(const [k,min,max] of [['size',12,19],['line',1.2,2.3],['gap',10,42],['margin',24,70]]){
    if(!Number.isFinite(style[k])||style[k]<min||style[k]>max)invalid()
    cv.style[k]=style[k]
  }
  for(const k of ['font','theme','color'])cv.style[k]=style[k]
  cv.title=str(title,100)
  cv.note=str(note)
  for(const k of Object.keys(fields))if(k in basic)cv.basic[k]=str(basic[k],100)
  if(basic.photo && basic.photo!='/sample.png' && !/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(basic.photo))invalid()
  cv.basic.photo=str(basic.photo,1000000)
  cv.sections=sections.map(s=>{
    if(!Object.hasOwn(types,s.type)||!Array.isArray(s.items))invalid()
    const items=s.items.map(i=>entry(str(i.title,100),str(i.role,100),str(i.period,100),str(i.text)))
    return {...section(s.type,items,str(s.name,40)),hidden:!!s.hidden}
  })
  return cv
}
export function parseText(text,title) {
  if(!text.trim()) throw new Error('未提取到文字，扫描件请先转成文字版')
  if(text.length>60000)throw new Error('简历文字超过 6 万字，请精简后导入')
  const doc=create()
  doc.title=title.slice(0,100)
  doc.basic.phone=text.match(/1[3-9]\d[ -]?\d{4}[ -]?\d{4}/)?.[0]||''
  doc.basic.email=text.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0].slice(0,100)||''
  doc.basic.name=text.match(/姓\s*名\s*[:：]?\s*([\u4e00-\u9fa5]{2,5})/)?.[1]||''
  doc.basic.role=text.match(/求职意向\s*[:：]?\s*([^\n|]+)/)?.[1].trim().slice(0,100)||''
  doc.sections=[]
  let current=section('custom',undefined,'个人信息')
  for(const line of text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)){
    const heading=line.replace(/[\s:：]/g,'').replace('教育经历','教育背景').replace('工作经验','工作经历')
    const type=Object.keys(types).find(k=>types[k][0]===heading)
    if(type){
      if(current.items[0].text)doc.sections.push(current)
      current=section(type)
    }else{
      const item=current.items[0]
      item.text+=(item.text?'\n':'')+line
    }
  }
  if(current.items[0].text)doc.sections.push(current)
  return doc
}
