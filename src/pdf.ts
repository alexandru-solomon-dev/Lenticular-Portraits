import { PDFDocument, grayscale, StandardFonts, drawObject, pushGraphicsState, popGraphicsState, concatTransformationMatrix, PrintScaling } from 'pdf-lib'
import type { Mark } from './calibration'
import { imageRect, mmToPx, pitch, viewIndex, type Frame, type Profile } from './model'

const pt=(mm:number)=>mm*72/25.4
const pause=()=>new Promise<void>(r=>setTimeout(r,0))
async function createPage(title:string) {
  const doc=await PDFDocument.create()
  doc.setTitle(title)
  doc.setCreator('Lenticular Studio')
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None)
  const page=doc.addPage([pt(210),pt(297)])
  const regular=await doc.embedFont(StandardFonts.Helvetica)
  const bold=await doc.embedFont(StandardFonts.HelveticaBold)
  function label(x:number,y:number,text:string,size=3,heavy=false) {
    page.drawText(text,{x:pt(x),y:pt(297-y),size:pt(size),font:heavy?bold:regular})
  }
  function embed(compressed:Uint8Array,cols:number,rows:number,gray:boolean,x:number,y:number,w:number,h:number) {
    const obj=doc.context.stream(compressed,{Type:'XObject',Subtype:'Image',Width:cols,Height:rows,
      BitsPerComponent:8,ColorSpace:gray?'DeviceGray':'DeviceRGB',Interpolate:false,Filter:'FlateDecode'})
    const name=page.node.newXObject('Raster',doc.context.register(obj))
    page.pushOperators(pushGraphicsState(),concatTransformationMatrix(pt(w),0,0,pt(h),pt(x),pt(297-y-h)),drawObject(name),popGraphicsState())
  }
  async function raster(bytes:Uint8Array<ArrayBuffer>,cols:number,rows:number,gray:boolean,x:number,y:number,w:number,h:number) {
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    embed(new Uint8Array(await new Response(stream).arrayBuffer()),cols,rows,gray,x,y,w,h)
  }
  async function finish() {
    const bytes=await doc.save()
    return new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
  }
  return {page,label,raster,embed,finish}
}
export async function calibrationPdf(marks:Mark[],progress:(n:number)=>void) {
  const pdf=await createPage('Lens pitch calibration | Lenticular Studio')
  let count=0
  for(const m of marks) {
    if(m.kind==='text') pdf.label(m.x,m.y,m.text,m.size,m.bold)
    else if(m.kind==='line') pdf.page.drawLine({start:{x:pt(m.x),y:pt(297-m.y)},end:{x:pt(m.x2),y:pt(297-m.y2)},thickness:pt(m.weight)})
    else {
      const bytes=new Uint8Array(m.cols*m.rows)
      for(let y=0;y<m.rows;y++) for(let x=0;x<m.cols;x++) bytes[y*m.cols+x]=m.sample(x,y)
      await pdf.raster(bytes,m.cols,m.rows,true,m.x,m.y,m.w,m.h)
      progress(Math.round(++count/20*95))
    }
  }
  return pdf.finish()
}
export type Output='grid'|'strip'|'full'
export type GuideMode = 'auto' | 'inside' | 'off'
export interface ArtSettings {
  width:number; height:number; mode:Output; stripAt:number; guides:GuideMode
  gridX:number; gridY:number; paperCell:number
}
export interface SheetTest {
  cell:number; frames:Frame[]; profile:Profile; guides:GuideMode; setId?:string
}
// Round shared boundaries once on the full artwork's pixel grid, including the last edge.
function cellBounds(cell:number, s:ArtSettings, p:Profile) {
  const cols=mmToPx(s.width,p.ppi),rows=mmToPx(s.height,p.ppi)
  const column=(cell-1)%s.gridX, row=Math.floor((cell-1)/s.gridX)
  const left=Math.round(column*cols/s.gridX), top=Math.round(row*rows/s.gridY)
  const width=Math.round((column+1)*cols/s.gridX)-left,height=Math.round((row+1)*rows/s.gridY)-top
  return {cols:width,rows:height,w:width*s.width/cols,h:height*s.height/rows,
    pageX:(210-s.width)/2+left*s.width/cols,pageY:(297-s.height)/2+top*s.height/rows}
}
export function geometry(s:ArtSettings,p:Profile) {
  const w=s.width,h=s.height
  const cols=mmToPx(w,p.ppi),rows=mmToPx(h,p.ppi)
  const vertical=p.axis==='vertical'
  if(s.mode==='grid') {
    const cell=cellBounds(s.paperCell,s,p)
    return {...cell,cutW:cell.cols,cutH:cell.rows,left:0,top:0,printW:cell.w,printH:cell.h,grid:true}
  }
  const cutW=s.mode==='strip'&&!vertical?Math.min(cols,mmToPx(18,p.ppi)):cols
  const cutH=s.mode==='strip'&&vertical?Math.min(rows,mmToPx(18,p.ppi)):rows
  const left=Math.round((cols-cutW)*s.stripAt/100),top=Math.round((rows-cutH)*s.stripAt/100)
  const printW=w*cutW/cols,printH=h*cutH/rows
  return {w,h,cols,rows,cutW,cutH,left,top,printW,printH,pageX:(210-printW)/2,pageY:(297-printH)/2,grid:false}
}

export async function gridIndexPdf(s:ArtSettings,p:Profile) {
  const pdf=await createPage('A4 proof grid index | Lenticular Studio')
  for(let cell=1;cell<=s.gridX*s.gridY;cell++) {
    const {pageX:x,pageY:y,w,h}=cellBounds(cell,s,p)
    pdf.page.drawRectangle({x:pt(x),y:pt(297-y-h),width:pt(w),height:pt(h),borderWidth:pt(0.12),borderColor:grayscale(0.76)})
    const size=Math.min(3.5,h*0.55,w*0.46)
    pdf.page.drawText(String(cell),{x:pt(x+Math.min(1.5,w*0.06)),y:pt(297-y-size-Math.min(1,h*0.06)),size:pt(size),color:grayscale(0.57)})
  }
  return pdf.finish()
}

// Guide rectangles are measured from the upper-left corner of the exported crop.
// Leave 5 mm beyond an outside rail for the printer's non-printable area.
export function alignmentGuides(g:ReturnType<typeof geometry>, p:Profile, mode:GuideMode) {
  const vertical = p.axis === 'vertical'
  const margin = vertical ? (297 - g.printH) / 2 : (210 - g.printW) / 2
  const depth = 3
  const inside = g.grid || mode === 'inside' || margin < depth + 1 + 5
  const span = vertical ? g.printH : g.printW
  const railDepth = Math.min(depth,span/4)
  const ends = inside ? [0, span - railDepth] : [-1 - railDepth, span + 1]
  const rails = mode === 'off' ? [] : ends.map(offset => vertical
    ? { x: 0, y: offset, w: g.printW, h: railDepth }
    : { x: offset, y: 0, w: railDepth, h: g.printH })
  return { inside, rails }
}

// Grid proofs reserve space for the lens guides before fitting each whole source view.
export function artworkRect(f:Frame,g:ReturnType<typeof geometry>,guides:ReturnType<typeof alignmentGuides>) {
  if(!g.grid) return imageRect(f,g.cols,g.rows)
  const [first,last]=guides.rails
  const insetX=last?.x>0 ? first.w*g.cols/g.w : 0
  const insetY=last?.y>0 ? first.h*g.rows/g.h : 0
  const rect=imageRect(f,g.cols-2*insetX,g.rows-2*insetY,'contain')
  return {...rect,x:rect.x+insetX,y:rect.y+insetY}
}

export async function artworkPdf(frames:Frame[],p:Profile,s:ArtSettings,progress:(n:number)=>void) {
  const pdf=await createPage('Interlaced portrait | Lenticular Studio')
  await drawArtwork(pdf,frames,p,s,progress)
  return pdf.finish()
}

export async function testSheetPdf(tests:SheetTest[],layout:ArtSettings,progress:(n:number)=>void) {
  const pdf=await createPage('A4 test sheet | Lenticular Studio')
  for(const [i,test] of tests.entries()) {
    const settings={...layout,mode:'grid' as const,paperCell:test.cell,guides:test.guides}
    await drawArtwork(pdf,test.frames,test.profile,settings,n=>progress(Math.round((i+n/100)*100/tests.length)))
  }
  return pdf.finish()
}

async function drawArtwork(pdf:Awaited<ReturnType<typeof createPage>>,frames:Frame[],p:Profile,s:ArtSettings,progress:(n:number)=>void) {
  if(frames.length<2 || pitch(p)*frames.length>p.ppi) throw Error('Choose fewer views or a higher output PPI to allow at least one pixel per view.')
  const g=geometry(s,p)
  const guides=alignmentGuides(g,p,s.guides)
  const canvas=document.createElement('canvas')
  canvas.width=g.cutW
  const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false})!
  const vertical=p.axis==='vertical'
  const effectivePpi=vertical?g.cols*25.4/g.w:g.rows*25.4/g.h
  const indices=Uint16Array.from({length:vertical?g.cutW:g.cutH},(_,i)=>viewIndex(i+(vertical?g.left:g.top),pitch(p),effectivePpi,frames.length))
  const {pageX,pageY}=g
  const compressor=new CompressionStream('deflate')
  const writer=compressor.writable.getWriter()
  const compressed=new Response(compressor.readable).arrayBuffer()
  // Render full-size coordinates in strips to limit memory and preserve phase in proof crops.
  for(let row=0;row<g.cutH;row+=128) {
    const height=Math.min(128,g.cutH-row)
    canvas.height=height
    const result=new Uint8Array(g.cutW*height*3)
    for(const [i,f] of frames.entries()) {
      const r=artworkRect(f,g,guides)
      ctx.fillStyle='white';ctx.fillRect(0,0,g.cutW,height)
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(f.image,r.x-g.left,r.y-g.top-row,r.width,r.height)
      const src=ctx.getImageData(0,0,g.cutW,height).data
      for(let y=0;y<height;y++) {
        if(!vertical && indices[row+y]!==i) continue
        for(let x=0;x<g.cutW;x++) {
          if(vertical && indices[x]!==i) continue
          const j=y*g.cutW+x
          result[j*3]=src[j*4];result[j*3+1]=src[j*4+1];result[j*3+2]=src[j*4+2]
        }
      }
    }
    await writer.write(result)
    progress(Math.round((row+height)/g.cutH*98))
    await pause()
  }
  await writer.close()
  pdf.embed(new Uint8Array(await compressed),g.cutW,g.cutH,false,pageX,pageY,g.printW,g.printH)
  canvas.width=canvas.height=1
  if (guides.rails.length) {
    // The pattern is constant along each ridge. Reuse the artwork's pixel grid
    // across ridges and its fractional phase, including the proof crop offset.
    const offset = vertical ? g.left : g.top
    const pattern = Uint8Array.from({ length: indices.length }, (_, i) =>
      255 * viewIndex(i + offset, pitch(p), effectivePpi, 2))
    for (const rail of guides.rails) {
      await pdf.raster(pattern, vertical ? pattern.length : 1, vertical ? 1 : pattern.length,
        true, pageX + rail.x, pageY + rail.y, rail.w, rail.h)
    }
  }
  const inkTop = pageY + Math.min(0,...guides.rails.map(r=>r.y))
  if(!g.grid && inkTop>=18) {
    pdf.label(12,10,`LENTICULAR STUDIO   /   ${s.mode.toUpperCase()}   /   ${pitch(p)} LPI   /   ${p.ppi} PPI   /   ${frames.length} views`,3,true)
    pdf.label(12,16,'A4 - Actual size (100%). Disable fit, shrink and borderless expansion.',2.7)
    if (guides.rails.length && inkTop >= 25) {
      pdf.label(12,22,'Lay the lens smooth side down. Rotate until the two striped guides switch together.',2.7)
    }
  }
}

