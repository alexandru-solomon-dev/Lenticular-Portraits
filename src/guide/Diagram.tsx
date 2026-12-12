import { useEffect, useRef } from 'react'
import portrait from './portrait.jpg?inline'

type Drawing = CanvasRenderingContext2D
const ink = '#24242a'
const paper = '#eeeae1'
const accent = '#694e9b'
const muted = '#625e69'

function line(c: Drawing, x: number, y: number, endX: number, endY: number, color = ink, width = 1) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x,y)
  c.lineTo(endX,endY)
  c.stroke()
}

function label(c: Drawing, words: string, x: number, y: number, size = 13, color = muted) {
  c.fillStyle = color
  c.font = `500 ${size}px "Segoe UI", sans-serif`
  c.fillText(words,x,y)
}

function ruler(c: Drawing, x: number, y: number, width: number, units: number) {
  line(c,x,y,x+width,y)
  for (let i = 0; i <= units; i++) {
    const at = x + width*i/units
    const tick = i%10===0 ? 13 : i%5===0 ? 8 : 4
    line(c,at,y,at,y-tick)
    if (i%20===0) label(c,String(i),at-4,y+16,11)
  }
}

function measure(c: Drawing, start: number, end: number, y: number, value: string) {
  line(c,start,y,end,y,accent)
  for (const x of [start,end]) line(c,x,y-6,x,y+6,accent,2)
  c.textAlign='center'
  label(c,value,(start+end)/2,y-8,16,accent)
  c.textAlign='left'
}

function printCheck(c: Drawing, id: string, fault: boolean) {
  const x = 34, end = 366
  if (id === 'print-scale') {
    label(c,'Physical ruler · mm',x,32)
    ruler(c,x,65,end-x,100)
    const printEnd = fault ? end-(end-x)*0.05 : end
    c.setLineDash([3,4])
    line(c,end,83,end,171,'#89828c')
    c.setLineDash([])
    label(c,'Printed 100 mm ruler',x,116)
    ruler(c,x,142,printEnd-x,100)
    measure(c,x,printEnd,191,fault?'95 mm':'100 mm')
  } else if (id === 'raster-size') {
    const finish = x+(end-x)*(fault?48.3/50.8:1)
    label(c,'Page scale verified · raster cross centres',x,36)
    c.setLineDash([3,4])
    line(c,end,55,end,185,'#89828c')
    c.setLineDash([])
    for(const point of [x,finish]) {
      line(c,point-11,97,point+11,97,ink,1.5)
      line(c,point,85,point,109,ink,1.5)
    }
    measure(c,x,finish,157,fault?'48.3 mm':'50.8 mm')
    label(c,'Reference span   50.8 mm',x,194)
  } else {
    label(c,'Magnified stripe patches',24,31)
    for(const [row,width] of [2,4,8].entries()) {
      const y=48+row*51
      label(c,['Fine','Medium','Coarse'][row],24,y+18,12)
      c.save()
      c.beginPath()
      c.rect(96,y,275,27)
      c.clip()
      c.fillStyle=fault&&row===0?'#95918b':'#f8f4e9'
      c.fillRect(96,y,275,27)
      if (!fault || row>0) {
        if (fault) c.filter=`blur(${row===1?2:0.6}px)`
        c.fillStyle=ink
        for(let x=92;x<380;x+=width*2) c.fillRect(x,y-4,width,35)
      }
      c.restore()
    }
  }
}

function inkTone(phase: number) {
  const level=Math.max(0,Math.min(1,0.5+Math.cos(phase*2*Math.PI)*1.9))
  const n=Math.round(37+level*185)
  return `rgb(${n},${n},${n})`
}

function opticalCheck(c: Drawing, id: string, fault: boolean, tilt: number) {
  const phase=tilt/100*0.65+0.32
  if (id==='pitch-drift') {
    label(c,'Through the lens · one pitch band',25,40)
    c.strokeStyle='#9f998e'
    c.strokeRect(24,72,352,68)
    for(let x=0;x<350;x++) {
      c.fillStyle=inkTone(phase+(fault?x/350*1.1:0))
      c.fillRect(25+x,73,1,66)
    }
    label(c,'Left edge',25,166)
    c.textAlign='right'
    label(c,'Right edge',375,166)
    c.textAlign='left'
  } else {
    label(c,'Top guide',22,44)
    label(c,'Bottom guide',22,182)
    for (const [index,y] of [26,165].entries()) {
      c.fillStyle=inkTone(phase+(fault&&index===1?0.47:0))
      c.fillRect(123,y,249,26)
      c.strokeStyle='#9f998e'
      c.strokeRect(123,y,249,26)
    }
    c.save()
    c.beginPath()
    c.rect(123,57,249,103)
    c.clip()
    for(let x=112;x<383;x+=15) line(c,x,57,x+(fault?9:0),160,'#aaa4b5',1)
    line(c,247,57,247,160,ink,2)
    line(c,247,57,247+(fault?9:0),160,'#a27cdc',2)
    c.restore()
    label(c,'Guide line',22,103,12,ink)
    label(c,'Lens ridge',22,124,12,accent)
  }
}

function parallax(c: Drawing, fault: boolean, step: number) {
  const view=(fault?[1,2,4,3,5]:[1,2,3,4,5])[step]
  c.fillStyle='#b1bdc3'
  c.fillRect(0,0,400,149)
  for (let x=15;x<400;x+=31) line(c,x,0,x,149,'#86969e',2)
  c.fillStyle='#b8a89a'
  c.fillRect(0,149,400,67)
  const x=200+(view-3)*31
  c.fillStyle='#948777'
  c.beginPath();c.ellipse(x+12,165,56,8,0,0,2*Math.PI);c.fill()
  const light=c.createRadialGradient(x-16,78,3,x+6,120,65)
  light.addColorStop(0,'#ffdbbd');light.addColorStop(0.4,'#d98a65');light.addColorStop(1,'#633f4a')
  c.fillStyle=light;c.beginPath();c.arc(x,114,50,0,2*Math.PI);c.fill()
  label(c,`Camera view ${view} / 5`,18,198,13,ink)
}

export function Diagram({id,fault,position,description}:{id:string;fault:boolean;position:number;description:string}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const c=canvas.current?.getContext('2d')
    if (!c) return
    c.setTransform(2,0,0,2,0,0)
    c.fillStyle=paper
    c.fillRect(0,0,400,216)
    if (id==='view-order') parallax(c,fault,position)
    else if (id==='mounting-skew'||id==='pitch-drift') opticalCheck(c,id,fault,position)
    else printCheck(c,id,fault)
  },[id,fault,position])
  if (id==='ghosting') return <div className="guide-photo" role="img" aria-label={description}>
    <img src={portrait} alt=""/>{fault&&<img src={portrait} alt="" className="ghost-copy"/>}
  </div>
  return <canvas className="guide-diagram" ref={canvas} width={800} height={432} role="img" aria-label={description}/>
}

