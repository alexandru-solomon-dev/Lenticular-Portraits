import { PDFDocument, grayscale, StandardFonts, drawObject, pushGraphicsState, popGraphicsState, concatTransformationMatrix, PrintScaling, rectangle, clip, endPath } from 'pdf-lib'
import type { Mark } from './calibration'
import { fmt, imageRect, pitch, printPlan, pxToMm, sourceForSlot, viewIndex, type Frame, type PrintFrame, type Profile } from './model'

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
  function embed(compressed:Uint8Array,cols:number,rows:number,gray:boolean,x:number,y:number,w:number,h:number,rasterW=w,rasterH=h) {
    const obj=doc.context.stream(compressed,{Type:'XObject',Subtype:'Image',Width:cols,Height:rows,
      BitsPerComponent:8,ColorSpace:gray?'DeviceGray':'DeviceRGB',Interpolate:false,Filter:'FlateDecode'})
    const name=page.node.newXObject('Raster',doc.context.register(obj))
    // Keep the pixel spacing exact. Clip the last partial pixel at the
    // requested physical edge instead of scaling every stripe to fit.
    page.pushOperators(pushGraphicsState(),
      rectangle(pt(x),pt(297-y-h),pt(w),pt(h)),clip(),endPath(),
      concatTransformationMatrix(pt(rasterW),0,0,pt(rasterH),pt(x),pt(297-y-rasterH)),drawObject(name),popGraphicsState())
  }
  async function raster(bytes:Uint8Array<ArrayBuffer>,cols:number,rows:number,gray:boolean,x:number,y:number,w:number,h:number,rasterW=w,rasterH=h) {
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    embed(new Uint8Array(await new Response(stream).arrayBuffer()),cols,rows,gray,x,y,w,h,rasterW,rasterH)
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
  gridX:number; gridY:number; paperCell:number; reverseStripes?:boolean
}
export interface SheetTest {
  cell:number; frames:Frame[]; profile:Profile; guides:GuideMode; setId?:string; reverseStripes?:boolean
}
export function cellLayout(layout:ArtSettings,test:SheetTest):ArtSettings {
  return {...layout,mode:'grid',paperCell:test.cell,guides:test.guides,reverseStripes:test.reverseStripes}
}
// Keep the physical index independent of each cell's pitch and view count.
function cellBounds(cell:number, s:ArtSettings) {
  const w=s.width/s.gridX,h=s.height/s.gridY
  const column=(cell-1)%s.gridX, row=Math.floor((cell-1)/s.gridX)
  return {w,h,pageX:(210-s.width)/2+column*w,pageY:(297-s.height)/2+row*h}
}
const coverPixels=(mm:number,ppi:number)=>Math.ceil(mm*ppi/25.4-1e-9)
export function geometry(s:ArtSettings,p:Profile,views:number) {
  const plan=printPlan(p,views)
  const {ppiX,ppiY}=plan
  const cell=s.mode==='grid'?cellBounds(s.paperCell,s):null
  const {w,h}=cell??{w:s.width,h:s.height}
  const cols=coverPixels(w,ppiX),rows=coverPixels(h,ppiY)
  const vertical=p.axis==='vertical'
  const printW=s.mode==='strip'&&!vertical?Math.min(w,18):w
  const printH=s.mode==='strip'&&vertical?Math.min(h,18):h
  const cutW=coverPixels(printW,ppiX),cutH=coverPixels(printH,ppiY)
  const left=Math.round((cols-cutW)*s.stripAt/100),top=Math.round((rows-cutH)*s.stripAt/100)
  return {w,h,cols,rows,cutW,cutH,left,top,printW,printH,plan,grid:!!cell,reverseStripes:s.reverseStripes,
    rasterW:pxToMm(cutW,ppiX),rasterH:pxToMm(cutH,ppiY),
    pageX:cell?.pageX??(210-printW)/2,pageY:cell?.pageY??(297-printH)/2}
}

export async function gridIndexPdf(s:ArtSettings) {
  const pdf=await createPage('A4 proof grid index | Lenticular Studio')
  for(let cell=1;cell<=s.gridX*s.gridY;cell++) {
    const {pageX:x,pageY:y,w,h}=cellBounds(cell,s)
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
export function artworkRect(f:PrintFrame,g:ReturnType<typeof geometry>,guides:ReturnType<typeof alignmentGuides>) {
  // Fit in millimetres first. The PDF may have different X and Y densities.
  const [first,last]=guides.rails
  const insetX=g.grid && last?.x>0 ? first.w : 0
  const insetY=g.grid && last?.y>0 ? first.h : 0
  const sx=g.plan.ppiX/25.4,sy=g.plan.ppiY/25.4
  // Cover the entire last pixel as well. Canvas can round a fractional
  // destination down, leaving a white line inside the PDF clip.
  const rect=g.grid?imageRect(f,g.w-2*insetX,g.h-2*insetY,'contain'):imageRect(f,g.cols/sx,g.rows/sy)
  return {x:(rect.x+insetX)*sx,y:(rect.y+insetY)*sy,width:rect.width*sx,height:rect.height*sy}
}

export async function artworkPdf(frames:PrintFrame[],p:Profile,s:ArtSettings,progress:(n:number)=>void) {
  const pdf=await createPage('Interlaced portrait | Lenticular Studio')
  await drawArtwork(pdf,frames,p,s,progress)
  return pdf.finish()
}

export async function testSheetPdf(tests:SheetTest[],layout:ArtSettings,progress:(n:number)=>void) {
  const pdf=await createPage('A4 test sheet | Lenticular Studio')
  for(const [i,test] of tests.entries()) {
    const settings=cellLayout(layout,test)
    await drawArtwork(pdf,test.frames,test.profile,settings,n=>progress(Math.round((i+n/100)*100/tests.length)))
  }
  return pdf.finish()
}

// Place both proofs on one page, with the same full-size source crop and
// print direction. Keep the label column clear of horizontal-lens strips.
export async function comparisonPdf(frames:Frame[],p:Profile,s:ArtSettings,progress:(n:number)=>void) {
  const pdf=await createPage('Stripe comparison | Lenticular Studio')
  const vertical=p.axis==='vertical'
  const strip={...s,mode:'strip' as const}
  pdf.label(12,17,'Stripe comparison',5,true)
  pdf.label(12,25,`${pitch(p)} LPI   /   ${frames.length} views   /   ${p.axis} ridges`,3)
  pdf.label(12,31,`Printer input: ${p.ppi} x ${p.ppiY??p.ppi} PPI`,3)
  pdf.label(12,37,`Artwork: ${s.width} x ${s.height} mm   /   ${s.stripAt}% position`,3)
  for(const [i,stripeMode] of (['native','equal'] as const).entries()) {
    const profile={...p,stripeMode}
    const plan=printPlan(profile,frames.length)
    const offset=vertical?76+80*i:94+56*i
    const labelY=vertical?offset-19:65+37*i
    pdf.label(12,labelY,i===0?'A   Printer raster':'B   Equal pixels per view',3.6,true)
    pdf.label(12,labelY+6,`${fmt(plan.across)} PPI across ridges`,3)
    pdf.label(12,labelY+11,`${fmt(plan.pixels)} px per view${i===0?' on average':''}`,3)
    const g=geometry(strip,profile,frames.length)
    if(vertical)g.pageY=offset
    else g.pageX=offset
    await drawArtwork(pdf,frames,profile,strip,n=>progress(Math.round((i*100+n)/2)),g)
  }
  const y=vertical?207:154
  pdf.label(12,y,vertical?'A is above B.':'A is on the left. B is on the right.',3.1,true)
  pdf.label(12,y+8,'Print A4 at 100%. Disable fit and expansion.',3)
  pdf.label(12,y+14,'Align the lens separately over each strip.',3)
  pdf.label(12,y+20,'Compare the centre and both ends as you tilt.',3)
  pdf.label(12,y+26,'Look for sharp edges and clean switches.',3)
  pdf.label(12,y+32,'The driver may resample strip B.',3)
  return pdf.finish()
}

// Both file formats must sample identical stripes, including fractional pitch.
export function* interlaceBands(frames:PrintFrame[],p:Profile,g:ReturnType<typeof geometry>,guides:ReturnType<typeof alignmentGuides>) {
  if(!g.plan.valid) throw Error('Use at least two views and allow one printer pixel per view across the ridges.')
  const canvas=document.createElement('canvas')
  canvas.width=g.cutW
  const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false})!
  const vertical=p.axis==='vertical'
  const effectivePpi=g.plan.across
  const indices=Uint16Array.from({length:vertical?g.cutW:g.cutH},(_,i)=>{
    const slot=viewIndex(i+(vertical?g.left:g.top),pitch(p),effectivePpi,frames.length)
    return sourceForSlot(slot,frames.length,g.reverseStripes)
  })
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
    yield {result,height,end:row+height}
  }
  canvas.width=canvas.height=1
}

async function drawArtwork(pdf:Awaited<ReturnType<typeof createPage>>,frames:PrintFrame[],p:Profile,s:ArtSettings,progress:(n:number)=>void,placed?:ReturnType<typeof geometry>) {
  const g=placed??geometry(s,p,frames.length)
  const guides=alignmentGuides(g,p,s.guides)
  const {pageX,pageY}=g
  const vertical=p.axis==='vertical'
  const compressor=new CompressionStream('deflate')
  const writer=compressor.writable.getWriter()
  const compressed=new Response(compressor.readable).arrayBuffer()
  for(const {result,end} of interlaceBands(frames,p,g,guides)) {
    await writer.write(result)
    progress(Math.round(end/g.cutH*98))
    await pause()
  }
  await writer.close()
  pdf.embed(new Uint8Array(await compressed),g.cutW,g.cutH,false,pageX,pageY,g.printW,g.printH,g.rasterW,g.rasterH)
  if (guides.rails.length) {
    // The pattern is constant along each ridge. Reuse the artwork's pixel grid
    // across ridges and its fractional phase, including the proof crop offset.
    const offset = vertical ? g.left : g.top
    const pattern = Uint8Array.from({ length: vertical?g.cutW:g.cutH }, (_, i) =>
      255 * viewIndex(i + offset, pitch(p), g.plan.across, 2))
    for (const rail of guides.rails) {
      await pdf.raster(pattern, vertical ? pattern.length : 1, vertical ? 1 : pattern.length,
        true, pageX + rail.x, pageY + rail.y, rail.w, rail.h,
        vertical ? g.rasterW : rail.w, vertical ? rail.h : g.rasterH)
    }
  }
  const inkTop = pageY + Math.min(0,...guides.rails.map(r=>r.y))
  if(!placed && !g.grid && inkTop>=18) {
    pdf.label(12,10,`LENTICULAR STUDIO   /   ${s.mode.toUpperCase()}   /   ${pitch(p)} LPI   /   ${fmt(g.plan.ppiX)} x ${fmt(g.plan.ppiY)} PPI   /   ${frames.length} views   /   ${fmt(g.plan.pixels)} px per view`,3,true)
    pdf.label(12,16,'A4 - Actual size (100%). Disable fit, shrink and borderless expansion.',2.7)
    if (guides.rails.length && inkTop >= 25) {
      pdf.label(12,22,'Lay the lens smooth side down. Rotate until the two striped guides switch together.',2.7)
    }
  }
}

