import { bands, fmt, lpiLabel, mmToPx, pitch, printerPpi, printPlan, pxToMm, stripeIndex, viewIndex, type Profile } from './model'

type Label = { kind: 'text'; x: number; y: number; text: string; size: number; bold: boolean }
type Line = { kind: 'line'; x: number; y: number; x2: number; y2: number; weight: number }
export type Patch = { kind: 'patch'; x: number; y: number; w: number; h: number; cols: number; rows: number; sample: (x: number,y: number)=>number; bandLpi?:number }
export type Mark = Label | Line | Patch

// Coordinates are in millimetres from the top left. Raster patches retain their native PPI.
export function calibration(p: Profile, center: number, fine: boolean, views: number): Mark[] {
  const marks: Mark[] = []
  const text = (x:number,y:number,value:string,size=3,bold=false) => marks.push({kind:'text',x,y,text:value,size,bold})
  const line = (x:number,y:number,x2:number,y2:number,weight=0.16) => marks.push({kind:'line',x,y,x2,y2,weight})
  const ppiY=p.ppiY??p.ppi
  const patch = (x:number,y:number,w:number,h:number,sample:Patch['sample'],bandLpi?:number,xPpi=p.ppi,yPpi=ppiY) => {
    const cols = mmToPx(w,xPpi), rows = mmToPx(h,yPpi)
    marks.push({kind:'patch',x,y,w:pxToMm(cols,xPpi),h:pxToMm(rows,yPpi),cols,rows,sample,bandLpi})
  }
  text(13,16,'LENTICULAR STUDIO',3,true)
  text(170,16,'A4  /  01',3,true)
  line(13,20,197,20)
  text(13,33,'Lens pitch calibration',7,true)
  text(13,41,`${p.nominal} LPI nominal   /   ${p.ppi} x ${ppiY} PPI   /   ${p.axis} lenses   /   ${fine?'fine':'coarse'} sweep`,3.2)
  text(13,51,'Print A4 at Actual size (100%). Disable fit, shrink and borderless expansion.',2.9)
  text(13,56,'Read section 02 through the lens. Check the rulers, raster crosses and fine stripes on bare paper.',2.75)
  text(13,63,'01    PHYSICAL SCALE',3.1,true)
  line(28,74,128,74)
  line(16,86,16,186)
  for (let i=0;i<=100;i++) {
    const tick = i%10===0 ? 3 : i%5===0 ? 2 : 1
    line(28+i,74,28+i,74-tick)
    line(16,86+i,16+tick,86+i)
    if(i%20===0) text(27+i,79,String(i),2.4)
  }
  text(140,74,'X / Y rulers: 100 mm',3)
  text(12,83,'0',2.5)
  text(12,191,'100',2.5)
  text(28,90,'02    OPTICAL PITCH',3.1,true)
  text(28,96,'Smooth side down. Rotate until one ridge follows a solid guide from end to end.',2.75)
  const vertical=p.axis==='vertical'
  // A straight reference works before the sheet's optical pitch is known.
  if (vertical) {
    line(23,100,23,183,0.25)
    line(198,100,198,183,0.25)
  } else {
    line(28,99,195,99,0.25)
    line(28,186,195,186,0.25)
  }
  bands(center,fine).forEach((lpi,i) => {
    const x=vertical?49:29+i*15
    const y=vertical?101+i*7.5:109
    text(vertical?28:x,vertical?y+3.8:105,lpiLabel(lpi),2.95)
    patch(x,y,vertical?146:7,vertical?4.6:73,(px,py)=>viewIndex(vertical?px:py,lpi,printerPpi(p),2)===0?0:255,lpi)
  })
  text(28,192,'Tilt back and forth. Pick the band whose ends and centre turn light and dark together.',2.75)
  line(13,196,197,196)
  text(13,205,'03    RASTER SCALE',3.1,true)
  text(90,205,'04    STRIPE DETAIL',3.1,true)
  const gap=p.ppi*2,gapY=ppiY*2
  const inset=mmToPx(2,p.ppi),insetY=mmToPx(2,ppiY)
  patch(13,209,55,55,(x,y)=>{
    const dx=Math.min(Math.abs(x-inset),Math.abs(x-inset-gap))
    const dy=Math.min(Math.abs(y-insetY),Math.abs(y-insetY-gapY))
    return (dx<=1 && dy<insetY)||(dy<=1 && dx<inset)?0:255
  })
  text(13,269,'Cross centres: 50.8 mm on both axes.',2.55)
  text(13,274,`X: ${gap} pixels  /  Y: ${gapY} pixels.`,2.55)
  const job=printPlan(p,views)
  ;[1,2,4,job.pixels].forEach((width,i)=>{
    const y=211+i*10
    if(i===3&&!job.valid) {
      text(90,y+3.8,'Job too fine. Reduce views or increase printer PPI.',2.7)
      return
    }
    text(90,y+3.8,i===3?`Job / ${width.toFixed(2)} px`:`${width} px`,2.7)
    for(const [offset,vert] of [[0,true],[29,false]] as const){
      if(i===3) {
        patch(134+offset,y,24,5,(x,y)=>255*(stripeIndex(vert?x:y,pitch(p),job.across,views)%2),
          undefined,vert?job.across:p.ppi,vert?ppiY:job.across)
      } else patch(134+offset,y,24,5,(x,y)=>Math.floor((vert?x:y)/width)%2===0?0:255)
    }
  })
  text(90,258,`Job: ${views} views at ${pitch(p)} LPI  /  ${fmt(job.across)} PPI across ridges.`,2.7)
  text(90,264,'Inspect with a loupe. Look for separate, even stripes.',2.55)
  text(90,270,'Merged detail can indicate resampling or ink spread.',2.55)
  line(13,280,197,280)
  text(13,286,'Best band at an end? Re-centre and repeat. Otherwise refine, then confirm on a full-width proof.',2.7)
  return marks
}
export function paintSheet(canvas: HTMLCanvasElement, marks: Mark[]) {
  const s=4
  canvas.width=210*s; canvas.height=297*s
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(s,s)
  for(const m of marks) {
    ctx.fillStyle='#18191f';ctx.strokeStyle='#272730'
    if(m.kind==='text'){
      ctx.font=`${m.bold?'bold ':''}${m.size}px Arial`
      ctx.fillText(m.text,m.x,m.y)
    }else if(m.kind==='line'){
      ctx.lineWidth=m.weight;ctx.beginPath();ctx.moveTo(m.x,m.y);ctx.lineTo(m.x2,m.y2);ctx.stroke()
    }else{
      const w=Math.max(1,Math.round(m.w*s)),h=Math.max(1,Math.round(m.h*s))
      const image=ctx.createImageData(w,h)
      // Area sampling keeps narrow stripes readable at preview resolution.
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        let total=0
        for(const k of [0.125,0.375,0.625,0.875]) total+=m.sample(Math.floor((x+k)*m.cols/w),Math.floor((y+k)*m.rows/h))
        const index=(y*w+x)*4
        image.data[index]=image.data[index+1]=image.data[index+2]=total/4
        image.data[index+3]=255
      }
      ctx.putImageData(image,Math.round(m.x*s),Math.round(m.y*s))
    }
  }
}

