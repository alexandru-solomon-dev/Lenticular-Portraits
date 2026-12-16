import { pitch, type LensAxis, type PrintFrame, type Profile } from './model'
import { alignmentGuides, artworkRect, cellLayout, geometry, type ArtSettings, type SheetTest } from './pdf'
import { foilLines, type Foil } from './foil'
import { trackPoint, type Point } from './focus'

type FrameAt=(i:number)=>PrintFrame|Promise<PrintFrame>
export interface FoilSource {
  layout:ArtSettings
  profile:Profile
  count:number
  frameAt:FrameAt
  sheet?:SheetTest[]
}

// Use the same placement, cropping and guide insets as the print encoder.
// Bound the total raster cache for a sheet, including mixed view counts.
export async function prepareFoil(source:FoilSource,signal:AbortSignal){
  const {layout,profile,count,frameAt,sheet}=source
  const page=layout.mode==='full'||!!sheet
  const entries=sheet?sheet.map(test=>({
    layout:cellLayout(layout,test),profile:test.profile,count:test.frames.length,
    frameAt:(i:number)=>test.frames[i]
  })):[{layout,profile,count,frameAt}]
  const cells=entries.map(item=>({...item,g:geometry(item.layout,item.profile,item.count)}))
  const width=page?210:cells[0].g.printW,height=page?297:cells[0].g.printH
  const area=cells.reduce((sum,c)=>sum+c.count*c.g.printW*c.g.printH,0)
  const scale=Math.min(1150/Math.max(width,height),Math.sqrt(12e6/area))
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  const rasters=[]
  let last=performance.now()
  for(const item of cells){
    const {g,profile,layout,count}=item
    const guides=alignmentGuides(g,profile,layout.guides)
    const w=canvas.width=Math.max(1,Math.round(g.printW*scale))
    const h=canvas.height=Math.max(1,Math.round(g.printH*scale))
    ctx.scale(w/g.cutW,h/g.cutH)
    ctx.imageSmoothingQuality='high'
    const frames:Uint8ClampedArray[]=[]
    for(let i=0;i<count;i++){
      if(performance.now()-last>25){
        await new Promise(resolve=>setTimeout(resolve,0))
        last=performance.now()
      }
      signal.throwIfAborted()
      const frame=await item.frameAt(i)
      const r=artworkRect(frame,g,guides)
      ctx.fillStyle='white'
      ctx.fillRect(0,0,g.cutW,g.cutH)
      ctx.drawImage(frame.image,r.x-g.left,r.y-g.top,r.width,r.height)
      if(guides.inside){
        ctx.fillStyle='#48474c'
        for(const rail of guides.rails)ctx.fillRect(rail.x/g.printW*g.cutW,rail.y/g.printH*g.cutH,
          rail.w/g.printW*g.cutW,rail.h/g.printH*g.cutH)
      }
      frames.push(ctx.getImageData(0,0,w,h).data)
    }
    rasters.push({g,w,h,frames,profile,guides,cell:layout.paperCell,
      x:page?g.pageX:0,y:page?g.pageY:0})
  }
  return {width,height,rasters}
}

type Prepared=Awaited<ReturnType<typeof prepareFoil>>
export interface Detail extends Point {aspect:number; ridges:number}

// Shift complete views, never the displayed composite. Keep an unmodified
// copy so resetting the point does not require regenerating a depth scene.
export function alignFoil(data:Prepared,cell:number,point:Point){
  const part=data.rasters.find(p=>p.cell===cell)
  if(!part)return
  const {w,h,frames,guides,g}=part
  const shifts=trackPoint(frames,w,h,point)
  if(!shifts)return
  const src=document.createElement('canvas'),out=document.createElement('canvas')
  src.width=out.width=w
  src.height=out.height=h
  const a=src.getContext('2d')!,b=out.getContext('2d',{willReadFrequently:true})!
  const buf=a.createImageData(w,h)
  const adjusted=frames.map((pixels,i)=>{
    const {x,y}=shifts[i]
    if(!x&&!y)return pixels
    buf.data.set(pixels)
    a.putImageData(buf,0,0)
    b.fillStyle='white'
    b.fillRect(0,0,w,h)
    b.drawImage(src,-x,-y)
    if(guides.inside){
      b.fillStyle='#48474c'
      for(const rail of guides.rails)b.fillRect(rail.x*w/g.printW,rail.y*h/g.printH,rail.w*w/g.printW,rail.h*h/g.printH)
    }
    return b.getImageData(0,0,w,h).data
  })
  return {...data,rasters:data.rasters.map(p=>p===part?{...part,frames:adjusted}:p)}
}

// Resample along each lenticule. All pixels along a scan line share the
// same view weights, including in the magnified inspection window.
export function drawFoil(canvas:HTMLCanvasElement,data:Prepared,foil:Foil,position:number,
  axis:LensAxis,cell:number,detail?:Detail){
  const ctx=canvas.getContext('2d')!
  const scale=900/Math.max(data.width,data.height)
  const width=Math.max(1,Math.round(detail?800*Math.min(1,detail.aspect):data.width*scale))
  const height=Math.max(1,Math.round(detail?800/Math.max(1,detail.aspect):data.height*scale))
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  for(const part of data.rasters){
    if(detail&&part.cell!==cell)continue
    const {g,frames,profile,w,h,x,y}=part
    const vertical=profile.axis==='vertical'
    const lpi=pitch(profile)
    const left=detail?0:Math.round(x*scale),top=detail?0:Math.round(y*scale)
    const dw=detail?width:Math.max(1,Math.round((x+g.printW)*scale)-left)
    const dh=detail?height:Math.max(1,Math.round((y+g.printH)*scale)-top)
    const span=vertical?g.printW:g.printH
    const along=vertical?g.printH:g.printW
    const acrossPx=vertical?dw:dh,alongPx=vertical?dh:dw
    const extent=detail?Math.min(span,detail.ridges*25.4/lpi,along*acrossPx/alongPx):span
    const length=detail?extent*alongPx/acrossPx:along
    const start=detail?Math.max(0,Math.min(span-extent,span*(vertical?detail.x:detail.y)-extent/2)):0
    const from=detail?Math.max(0,Math.min(along-length,along*(vertical?detail.y:detail.x)-length/2)):0
    const lines=foilLines({axis:profile.axis,lpi,count:frames.length,reversed:!!g.reverseStripes,
      offset:vertical?x-data.width/2:y-data.height/2},foil,position,axis,start,extent,acrossPx)
    const output=ctx.createImageData(dw,dh)
    const dest=output.data
    const rows=vertical?h:w,cols=vertical?w:h
    // Blend once per source row and interpolate that line to the screen.
    // The loupe can show hundreds of pixels from just a few dozen rows.
    const rowStride=(vertical?w:1)*4
    const first=Math.max(0,Math.floor(from*rows/along-.5))
    const last=Math.min(rows-1,Math.ceil((from+length)*rows/along-.5))
    const sum=new Float32Array((last-first+2)*3)
    const offsets=new Int32Array(alongPx)
    const fractions=new Float32Array(alongPx)
    for(let j=0;j<alongPx;j++){
      const row=Math.max(first,Math.min(last,(from+(j+.5)*length/alongPx)*rows/along-.5))
      offsets[j]=(Math.floor(row)-first)*3
      fractions[j]=row-Math.floor(row)
    }
    for(let i=0;i<acrossPx;i++){
      const {gain,light,taps}=lines[i]
      sum.fill(0)
      for(const tap of taps){
        const src=frames[tap.index]
        const col=Math.max(0,Math.min(cols-1,tap.mm*cols/span-.5))
        const base=Math.floor(col),stride=vertical?4:w*4
        const a=base*stride,b=Math.min(cols-1,base+1)*stride
        const wb=(col-base)*tap.weight,wa=tap.weight-wb
        for(let j=first,k=0;j<=last;j++,k+=3){
          const u=j*rowStride+a,v=j*rowStride+b
          sum[k]+=src[u]*wa+src[v]*wb
          sum[k+1]+=src[u+1]*wa+src[v+1]*wb
          sum[k+2]+=src[u+2]*wa+src[v+2]*wb
        }
      }
      for(let j=0;j<alongPx;j++){
        const d=(vertical?j*dw+i:i*dw+j)*4
        const k=offsets[j],b=fractions[j]*gain,a=gain-b
        dest[d]=sum[k]*a+sum[k+3]*b+light
        dest[d+1]=sum[k+1]*a+sum[k+4]*b+light
        dest[d+2]=sum[k+2]*a+sum[k+5]*b+light
        dest[d+3]=255
      }
    }
    ctx.putImageData(output,left,top)
  }
}
