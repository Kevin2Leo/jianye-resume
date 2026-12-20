import {parseBackup,parseText} from './data'

async function pdfText(file){
  const pdf=await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const job=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useSystemFonts:true})
  try{
    const doc=await job.promise
    let text=''
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i)
      const content=await page.getTextContent()
      for(const part of content.items)if(part.str!==undefined) text+=part.str+(part.hasEOL?'\n':'')
      text+='\n'
    }
    return text
  }finally{await job.destroy()}
}

export async function readFile(file){
  if(file.size>12*1024*1024)throw new Error('请选择 12 MB 以内的文件')
  const ext=file.name.split('.').pop().toLowerCase()
  if(ext==='json')return parseBackup(await file.text())
  let text
  if(ext==='txt')text=await file.text()
  else if(ext==='pdf')text=await pdfText(file)
  else if(ext==='docx'){
    const mammoth=(await import('mammoth/mammoth.browser')).default
    text=(await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()})).value
  }else throw new Error('请选择 PDF、DOCX、TXT 或简页 JSON 备份')
  return parseText(text,file.name.replace(/\.[^.]+$/,''))
}
export async function readPhoto(file){
  if(file.size>12*1024*1024)throw new Error()
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  canvas.width=360
  canvas.height=450
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,360,450)
  const ratio=Math.max(360/img.width,450/img.height)
  const w=img.width*ratio,h=img.height*ratio
  ctx.drawImage(img,(360-w)/2,(450-h)/2,w,h)
  img.close()
  return canvas.toDataURL('image/jpeg',.9)
}
