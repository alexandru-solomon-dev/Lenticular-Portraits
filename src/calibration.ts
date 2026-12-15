import { bands, fmt, lpiLabel, mmToPx, pitch, printerPpi, printPlan, pxToMm, stripeIndex, viewIndex, type Profile } from './model'

type Label = { kind: 'text'; x: number; y: number; text: string; size: number; bold: boolean }
type Line = { kind: 'line'; x: number; y: number; x2: number; y2: number; weight: number }
export type Patch = { kind: 'patch'; x: number; y: number; w: number; h: number; cols: number; rows: number; sample: (x: number,y: number)=>number; bandLpi?:number }
export type Mark = Label | Line | Patch

// Section 02 in page millimetres, including labels and alignment guides.
export const pitchPanel = {x:21, y:52, w:179, h:160}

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
  text(13,16,'Lens pitch calibration',6.5,true)
  text(156,16,'LENTICULAR STUDIO',3,true)
  text(13,22,`${p.nominal} LPI nominal   /   ${p.ppi} x ${ppiY} PPI   /   ${p.axis} lenses   /   ${fine?'fine':'coarse'} sweep`,3.2)
  text(13,28,'Print A4 at actual size (100%). Disable fit, shrink and borderless expansion. Check sections 01, 03 and 04 on bare paper.',2.9)
  line(13,32,197,32)
  text(13,39,'01    PHYSICAL SCALE',3.2,true)
  text(13,44,'Both rulers should measure 100 mm.',2.8)
  line(92,39,192,39)
  line(14,56,14,156)
  for (let i=0;i<=100;i++) {
    const tick = i%10===0 ? 3 : i%5===0 ? 2 : 1
    line(92+i,39,92+i,39-tick)
    line(14,56+i,14+tick,56+i)
    if(i%20===0) text(91+i,44,String(i),2.6)
  }
  text(13,53,'0',2.6)
  text(12,161,'100',2.6)
  text(23,50,'02    OPTICAL PITCH',3.5,true)
  text(66,50,'Place the smooth side down. Align one ridge with a solid guide from end to end.',3)
  const vertical=p.axis==='vertical'
  const top=pitchPanel.y+2, bottom=pitchPanel.y+pitchPanel.h-2
  const values=bands(center,fine)
  const bandGap=2
  const span=vertical?bottom-top-4:168
  const thickness=(span-bandGap*(values.length-1))/values.length
  // A straight reference works before the sheet's optical pitch is known.
  if (vertical) {
    line(23,top,23,bottom,0.25)
    line(198,top,198,bottom,0.25)
  } else {
    line(25,top,197,top,0.25)
    line(25,bottom,197,bottom,0.25)
  }
  values.forEach((lpi,i) => {
    const offset=i*(thickness+bandGap)
    const x=vertical?41:27+offset
    const y=vertical?top+2+offset:top+9
    text(vertical?26:x,vertical?y+thickness/2+1.2:top+6,lpiLabel(lpi),3.4,true)
    patch(x,y,vertical?154:thickness,vertical?thickness:bottom-y-2,
      (px,py)=>viewIndex(vertical?px:py,lpi,printerPpi(p),2)===0?0:255,lpi)
  })
  text(23,215,'Tilt back and forth. Pick the band whose ends and centre turn light and dark together.',3)
  line(13,219,197,219)
  text(13,226,'03    RASTER SCALE',3.2,true)
  text(80,226,'04    STRIPE DETAIL',3.2,true)
  const gap=p.ppi*2,gapY=ppiY*2
  const inset=mmToPx(2,p.ppi),insetY=mmToPx(2,ppiY)
  patch(13,229,55,55,(x,y)=>{
    const dx=Math.min(Math.abs(x-inset),Math.abs(x-inset-gap))
    const dy=Math.min(Math.abs(y-insetY),Math.abs(y-insetY-gapY))
    return (dx<=1 && dy<insetY)||(dy<=1 && dx<inset)?0:255
  })
  text(19,252,'Cross centres should be',2.8)
  text(19,257,'50.8 mm apart on both axes.',2.8,true)
  text(19,263,`X: ${gap} px   /   Y: ${gapY} px`,2.6)
  const job=printPlan(p,views)
  ;[1,2,4,job.pixels].forEach((width,i)=>{
    const y=230+i*8
    if(i===3&&!job.valid) {
      text(80,y+3.8,'Job too fine. Reduce views or increase printer PPI.',2.7)
      return
    }
    text(80,y+3.8,i===3?`Job / ${width.toFixed(2)} px`:`${width} px`,2.9)
    for(const [offset,vert] of [[0,true],[29,false]] as const){
      if(i===3) {
        patch(134+offset,y,24,5,(x,y)=>255*(stripeIndex(vert?x:y,pitch(p),job.across,views)%2),
          undefined,vert?job.across:p.ppi,vert?ppiY:job.across)
      } else patch(134+offset,y,24,5,(x,y)=>Math.floor((vert?x:y)/width)%2===0?0:255)
    }
  })
  text(80,265,`Job: ${views} views at ${pitch(p)} LPI  /  ${fmt(job.across)} PPI across ridges.`,2.8)
  text(80,270,'Check for separate, even stripes with a loupe.',2.7)
  text(80,274,'Merged detail can indicate resampling or ink spread.',2.7)
  line(80,277,197,277)
  text(80,282,'If an end band wins, re-centre and repeat. Otherwise refine and print a full-width proof.',2.7)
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

